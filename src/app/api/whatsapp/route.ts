// Webhook di WhatsApp (Meta Cloud API). GET: verifica iniziale. POST: messaggi in arrivo, a cui risponde l'assistente IA.
import { after, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCompany } from "@/lib/company";
import { limitText, overLimit, runAssistant } from "@/lib/assistant/agent";
import { assistantConfigured, getAssistantSettings, whatsappConfigured } from "@/lib/assistant/settings";
import { markReadAndTyping, parseWebhook, sendWhatsAppText, validSignature, type WhatsAppIncoming } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const OWNER_PAUSE_HOURS = 12; // dopo una risposta del titolare dall'app, l'IA tace in quella chat

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === token) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("forbidden", { status: 403 });
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-hub-signature-256"))) return new Response("invalid signature", { status: 401 });
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("bad json", { status: 400 });
  }
  const { incoming, echoes } = parseWebhook(payload);

  // Rispondiamo subito 200 a Meta (altrimenti ripete l'invio) e lavoriamo dopo.
  after(async () => {
    for (const e of echoes) await recordOwnerReply(e.to, e.id, e.text);
    if (!whatsappConfigured() || !assistantConfigured() || !(await getAssistantSettings()).whatsappEnabled) {
      for (const m of incoming) await storeOnly(m);
      return;
    }
    for (const m of incoming) await handle(m).catch((err) => console.error("[whatsapp] gestione messaggio:", err));
  });
  return NextResponse.json({ ok: true });
}

async function conversationFor(from: string, name?: string) {
  return db.conversation.upsert({
    where: { channel_externalId: { channel: "WHATSAPP", externalId: from } },
    create: { channel: "WHATSAPP", externalId: from, contactName: name, locale: from.startsWith("39") ? "it" : "en" },
    update: name ? { contactName: name } : {},
  });
}

const already = async (externalId: string) => Boolean(await db.chatMessage.findUnique({ where: { externalId }, select: { id: true } }));

// Assistente spento: il messaggio resta visibile in Admin → Assistente IA e risponde il titolare dall'app.
async function storeOnly(m: WhatsAppIncoming) {
  if (await already(m.id)) return;
  const c = await conversationFor(m.from, m.name);
  await db.chatMessage.create({ data: { conversationId: c.id, role: "user", text: m.text ?? "[messaggio non di testo]", externalId: m.id } });
  await db.conversation.update({ where: { id: c.id }, data: { updatedAt: new Date() } });
}

async function handle(m: WhatsAppIncoming) {
  if (await already(m.id)) return; // Meta a volte rimanda lo stesso messaggio
  const conversation = await conversationFor(m.from, m.name);
  const company = await getCompany();

  if (conversation.pausedUntil && conversation.pausedUntil > new Date()) return storeOnly(m);
  if (!m.text) {
    await storeOnly(m);
    const t = conversation.locale === "en"
      ? "For now I can only read text messages: could you write your question? 🙂"
      : "Per ora riesco a leggere solo i messaggi scritti: mi scrivi la tua domanda? 🙂";
    await sendWhatsAppText(m.from, t);
    return;
  }
  if (await overLimit(conversation.id)) {
    await storeOnly(m);
    await sendWhatsAppText(m.from, limitText(company, conversation.locale));
    return;
  }

  await markReadAndTyping(m.id);
  const { reply } = await runAssistant(conversation, m.text, { externalId: m.id });
  await sendWhatsAppText(m.from, reply);
}

async function recordOwnerReply(to: string, id: string, text: string | null) {
  if (await already(id)) return;
  const c = await conversationFor(to);
  await db.chatMessage.create({ data: { conversationId: c.id, role: "owner", text: text ?? "[messaggio non di testo]", externalId: id } });
  await db.conversation.update({ where: { id: c.id }, data: { pausedUntil: new Date(Date.now() + OWNER_PAUSE_HOURS * 3600_000) } });
}
