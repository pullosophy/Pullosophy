import { createHmac, timingSafeEqual } from "node:crypto";

// WhatsApp Business Cloud API (Meta): verifica dei webhook e invio dei messaggi di risposta.
const API_VERSION = process.env.WHATSAPP_API_VERSION ?? "v26.0";

// Meta firma ogni webhook con l'App Secret: senza firma valida il messaggio si scarta.
export function validSignature(rawBody: string, header: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const got = header.slice("sha256=".length);
  return got.length === expected.length && timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

async function call(body: Record<string, unknown>) {
  try {
    return await post(body);
  } catch (err) {
    console.error("[whatsapp] invio non riuscito:", err);
    return false;
  }
}

async function post(body: Record<string, unknown>) {
  const res = await fetch(`https://graph.facebook.com/${API_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
  });
  if (!res.ok) console.error(`[whatsapp] ${res.status}:`, await res.text().catch(() => ""));
  return res.ok;
}

export function sendWhatsAppText(to: string, text: string) {
  return call({ recipient_type: "individual", to, type: "text", text: { preview_url: true, body: text.slice(0, 4000) } });
}

// Spunte blu sul messaggio del cliente e "sta scrivendo…" mentre l'IA prepara la risposta.
export function markReadAndTyping(messageId: string) {
  return call({ status: "read", message_id: messageId, typing_indicator: { type: "text" } });
}

export type WhatsAppIncoming = { id: string; from: string; name?: string; text: string | null };
export type WhatsAppEcho = { id: string; to: string; text: string | null };

type Change = {
  field?: string;
  value?: {
    contacts?: { wa_id?: string; profile?: { name?: string } }[];
    messages?: { id: string; from: string; type: string; text?: { body?: string }; button?: { text?: string }; interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } } }[];
    message_echoes?: { id: string; to: string; type: string; text?: { body?: string } }[];
  };
};

// Estrae i messaggi dei clienti e (con la coesistenza) le risposte scritte dal titolare dall'app WhatsApp Business.
export function parseWebhook(payload: unknown): { incoming: WhatsAppIncoming[]; echoes: WhatsAppEcho[] } {
  const incoming: WhatsAppIncoming[] = [];
  const echoes: WhatsAppEcho[] = [];
  const entries = (payload as { entry?: { changes?: Change[] }[] })?.entry ?? [];
  for (const entry of entries) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (!v) continue;
      for (const m of v.messages ?? []) {
        const name = v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
        const text =
          m.type === "text" ? (m.text?.body ?? null)
          : m.type === "button" ? (m.button?.text ?? null)
          : m.type === "interactive" ? (m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? null)
          : null;
        incoming.push({ id: m.id, from: m.from, name, text });
      }
      for (const e of v.message_echoes ?? []) echoes.push({ id: e.id, to: e.to, text: e.type === "text" ? (e.text?.body ?? null) : null });
    }
  }
  return { incoming, echoes };
}
