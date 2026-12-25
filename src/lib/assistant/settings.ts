import { db } from "@/lib/db";

// Impostazioni dell'assistente IA, modificabili da Admin → Assistente IA (tabella Setting, chiavi "assistant.*").
export const ASSISTANT_MODELS = [
  { id: "claude-opus-5-6", label: "Claude Opus 5.6 (il più bravo, costa di più)" },
  { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6 (via di mezzo)" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (il più economico)" },
] as const;

export type AssistantSettings = {
  siteEnabled: boolean;
  whatsappEnabled: boolean;
  model: string;
  dailyLimit: number; // messaggi dei clienti al giorno, su tutti i canali: oltre, l'IA rimanda all'email
  notes: string; // istruzioni extra del titolare (orari, promozioni, cose da dire o non dire)
};

export const ASSISTANT_KEYS = ["assistant.siteEnabled", "assistant.whatsappEnabled", "assistant.model", "assistant.dailyLimit", "assistant.notes"] as const;

const DEFAULTS: AssistantSettings = { siteEnabled: true, whatsappEnabled: true, model: "claude-opus-5-6", dailyLimit: 300, notes: "" };

export async function getAssistantSettings(): Promise<AssistantSettings> {
  let v: Record<string, string> = {};
  try {
    const rows = await db.setting.findMany({ where: { key: { in: [...ASSISTANT_KEYS] } } });
    v = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  } catch (err) {
    console.error("[assistant] lettura impostazioni:", err);
  }
  const bool = (k: string, d: boolean) => (v[k] === undefined ? d : v[k] === "1");
  const model = ASSISTANT_MODELS.some((m) => m.id === v["assistant.model"]) ? v["assistant.model"] : DEFAULTS.model;
  const limit = Number(v["assistant.dailyLimit"]);
  return {
    siteEnabled: bool("assistant.siteEnabled", DEFAULTS.siteEnabled),
    whatsappEnabled: bool("assistant.whatsappEnabled", DEFAULTS.whatsappEnabled),
    model,
    dailyLimit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : DEFAULTS.dailyLimit,
    notes: v["assistant.notes"] ?? DEFAULTS.notes,
  };
}

// Senza chiave Anthropic l'assistente resta spento ovunque (il sito non mostra la chat).
export const assistantConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

export const whatsappConfigured = () =>
  Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_APP_SECRET && process.env.WHATSAPP_VERIFY_TOKEN);
