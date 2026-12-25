// Chat dell'assistente IA sul sito. GET: messaggi di una conversazione. POST: nuovo messaggio del cliente.
import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCompany } from "@/lib/company";
import { getCustomer } from "@/lib/customer-auth";
import { getLocale } from "@/lib/i18n";
import { MAX_MESSAGE_CHARS, limitText, overLimit, runAssistant } from "@/lib/assistant/agent";
import { assistantConfigured, getAssistantSettings } from "@/lib/assistant/settings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NEW_CONVERSATIONS_PER_IP = 15; // al giorno

const body = z.object({
  conversationId: z.string().regex(/^[a-f0-9]{32}$/).optional(),
  message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
});

async function enabled() {
  return assistantConfigured() && (await getAssistantSettings()).siteEnabled;
}

function ipHash(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  return createHash("sha256").update(`pullosophy-chat:${ip}`).digest("hex").slice(0, 32);
}

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[a-f0-9]{32}$/.test(id)) return NextResponse.json({ messages: [] });
  const messages = await db.chatMessage.findMany({
    where: { conversationId: id, conversation: { channel: "SITE" } },
    orderBy: { createdAt: "asc" },
    take: 60,
    select: { role: true, text: true },
  });
  return NextResponse.json({ messages: messages.map((m) => ({ role: m.role === "user" ? "user" : "assistant", text: m.text })) });
}

export async function POST(req: Request) {
  if (!(await enabled())) return NextResponse.json({ error: "disabled" }, { status: 503 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const [customer, locale, company] = await Promise.all([getCustomer(), getLocale(), getCompany()]);
  let conversation = parsed.data.conversationId
    ? await db.conversation.findFirst({ where: { id: parsed.data.conversationId, channel: "SITE" } })
    : null;

  if (!conversation) {
    const hash = ipHash(req);
    const recent = await db.conversation.count({ where: { ipHash: hash, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } } });
    if (recent >= NEW_CONVERSATIONS_PER_IP) return NextResponse.json({ conversationId: null, reply: limitText(company, locale) });
    conversation = await db.conversation.create({
      data: { id: randomBytes(16).toString("hex"), channel: "SITE", ipHash: hash, locale, customerId: customer?.id ?? null },
    });
  } else if (customer && conversation.customerId !== customer.id) {
    conversation = await db.conversation.update({ where: { id: conversation.id }, data: { customerId: customer.id } });
  }

  if (conversation.pausedUntil && conversation.pausedUntil > new Date()) {
    await db.chatMessage.create({ data: { conversationId: conversation.id, role: "user", text: parsed.data.message } });
    return NextResponse.json({ conversationId: conversation.id, reply: null });
  }
  if (await overLimit(conversation.id)) return NextResponse.json({ conversationId: conversation.id, reply: limitText(company, locale) });

  const { reply } = await runAssistant(conversation, parsed.data.message);
  return NextResponse.json({ conversationId: conversation.id, reply });
}
