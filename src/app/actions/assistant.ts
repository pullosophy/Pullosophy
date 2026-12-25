"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { ADMIN_COOKIE, adminToken } from "@/lib/admin-auth";
import { ASSISTANT_MODELS } from "@/lib/assistant/settings";
import { sendWhatsAppText } from "@/lib/whatsapp";

async function requireAdmin() {
  const token = await adminToken();
  if (!token || (await cookies()).get(ADMIN_COOKIE)?.value !== token) redirect("/admin/login");
}

const back = (msg: string, chat?: string) =>
  redirect(`/admin/assistente?ok=${encodeURIComponent(msg)}${chat ? `&chat=${chat}#chat` : ""}`);

// Admin → Assistente IA: accensione per canale, modello, limite giornaliero e note per l'IA.
export async function saveAssistantSettings(formData: FormData) {
  await requireAdmin();
  const model = String(formData.get("model") ?? "");
  const limit = Math.max(1, Math.min(10000, Math.floor(Number(formData.get("dailyLimit")) || 300)));
  const rows = [
    { key: "assistant.siteEnabled", value: formData.get("siteEnabled") === "on" ? "1" : "0" },
    { key: "assistant.whatsappEnabled", value: formData.get("whatsappEnabled") === "on" ? "1" : "0" },
    { key: "assistant.model", value: ASSISTANT_MODELS.some((m) => m.id === model) ? model : ASSISTANT_MODELS[0].id },
    { key: "assistant.dailyLimit", value: String(limit) },
    { key: "assistant.notes", value: String(formData.get("notes") ?? "").trim().slice(0, 4000) },
  ];
  await db.$transaction(rows.map((r) => db.setting.upsert({ where: { key: r.key }, create: r, update: { value: r.value } })));
  revalidatePath("/", "layout");
  back("Impostazioni dell'assistente salvate");
}

// Pausa dell'IA in una conversazione: risponde il titolare.
export async function setConversationPause(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const hours = Number(formData.get("hours") ?? 0);
  await db.conversation.update({ where: { id }, data: { pausedUntil: hours > 0 ? new Date(Date.now() + hours * 3600_000) : null } });
  back(hours > 0 ? `IA in pausa per ${hours} ore in questa chat` : "IA riattivata in questa chat", id);
}

// Risposta del titolare dal pannello: su WhatsApp parte subito, sul sito compare quando il cliente riapre la chat.
export async function replyAsOwner(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const text = String(formData.get("text") ?? "").trim().slice(0, 4000);
  if (!text) back("Scrivi un messaggio", id);
  const c = await db.conversation.findUniqueOrThrow({ where: { id } });
  if (c.channel === "WHATSAPP" && c.externalId) {
    const sent = await sendWhatsAppText(c.externalId, text);
    if (!sent) back("Messaggio NON inviato: WhatsApp ha rifiutato l'invio (oltre 24 ore dall'ultimo messaggio del cliente, o chiavi errate)", id);
  }
  await db.chatMessage.create({ data: { conversationId: id, role: "owner", text } });
  await db.conversation.update({ where: { id }, data: { pausedUntil: new Date(Date.now() + 12 * 3600_000) } });
  back(c.channel === "WHATSAPP" ? "Risposta inviata su WhatsApp. L'IA tace in questa chat per 12 ore" : "Risposta salvata: il cliente la vede riaprendo la chat del sito. L'IA tace per 12 ore", id);
}
