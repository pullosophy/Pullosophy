import Link from "next/link";
import { db } from "@/lib/db";
import { ASSISTANT_MODELS, assistantConfigured, getAssistantSettings, whatsappConfigured } from "@/lib/assistant/settings";
import { replyAsOwner, saveAssistantSettings, setConversationPause } from "@/app/actions/assistant";
import { SubmitButton } from "../submit-button";

const field = "mt-1 w-full rounded border border-black/20 px-3 py-2 text-sm";
const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://pullosophy.vercel.app").replace(/\/$/, "");

function Status({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className={ok ? "text-green-700" : "text-brand"}>{ok ? "✓" : "✗"}</span>
      <span>{children}</span>
    </li>
  );
}

const when = (d: Date) => d.toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ ok?: string; chat?: string }> }) {
  const { ok, chat } = await searchParams;
  const since = new Date(Date.now() - 24 * 3600_000);
  const month = new Date(Date.now() - 30 * 24 * 3600_000);
  const [settings, today, last30, conversations, selected] = await Promise.all([
    getAssistantSettings(),
    db.chatMessage.count({ where: { role: "user", createdAt: { gte: since } } }),
    db.chatMessage.count({ where: { role: "user", createdAt: { gte: month } } }),
    db.conversation.findMany({
      where: { messages: { some: {} } },
      orderBy: { updatedAt: "desc" },
      take: 40,
      include: { _count: { select: { messages: true } }, messages: { orderBy: { createdAt: "desc" }, take: 1 } },
    }),
    chat ? db.conversation.findUnique({ where: { id: chat }, include: { messages: { orderBy: { createdAt: "asc" }, take: 200 } } }) : null,
  ]);
  const key = assistantConfigured();
  const wa = whatsappConfigured();
  const paused = (d: Date | null) => Boolean(d && d > new Date());

  return (
    <div className="space-y-8">
      <div className="max-w-2xl space-y-3">
        <h1 className="text-2xl font-bold">Assistente IA</h1>
        {ok && <p className="rounded bg-green-600/15 px-3 py-2 text-sm">{ok}</p>}
        <p className="text-sm opacity-70">
          Risponde ai clienti 24 ore su 24 nella chat del sito e su WhatsApp: cerca prodotti, prezzi e disponibilità nel catalogo, spiega spedizioni e
          resi, dice lo stato di un ordine (con numero ed email). Non può fare sconti, rimborsi o modifiche agli ordini: per quello rimanda a te.
        </p>
        <ul className="space-y-1 rounded border border-black/10 p-4 text-sm">
          <Status ok={key}>
            Chiave Claude (ANTHROPIC_API_KEY) {key ? "impostata" : "mancante: senza, la chat non compare sul sito. Vedi la guida."}
          </Status>
          <Status ok={wa}>
            WhatsApp {wa ? "collegato" : "non collegato (mancano WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET o WHATSAPP_VERIFY_TOKEN)"}
          </Status>
          <li className="pt-1 text-xs opacity-70">
            Indirizzo del webhook da incollare su Meta: <code className="select-all rounded bg-black/5 px-1">{SITE}/api/whatsapp</code>
          </li>
          <li className="text-xs opacity-70">
            Messaggi dei clienti: {today} nelle ultime 24 ore (limite {settings.dailyLimit}), {last30} negli ultimi 30 giorni.
          </li>
        </ul>
      </div>

      <form action={saveAssistantSettings} className="max-w-2xl space-y-4 rounded border border-black/10 p-4">
        <h2 className="font-semibold">Impostazioni</h2>
        <label className="flex items-center gap-2 text-sm">
          <input name="siteEnabled" type="checkbox" defaultChecked={settings.siteEnabled} />
          <span className="font-medium">Chat sul sito accesa</span>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input name="whatsappEnabled" type="checkbox" defaultChecked={settings.whatsappEnabled} />
          <span className="font-medium">Risposte automatiche su WhatsApp accese</span>
        </label>
        <label className="block text-sm">
          <span className="font-medium">Modello IA</span>
          <select name="model" defaultValue={settings.model} className={field}>
            {ASSISTANT_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs opacity-60">Haiku costa circa 40 volte meno di Opus ed è adatto a domande semplici; Opus capisce meglio le richieste difficili.</span>
        </label>
        <label className="block text-sm">
          <span className="font-medium">Limite di messaggi dei clienti al giorno (tutti i canali)</span>
          <input name="dailyLimit" type="number" min={1} max={10000} defaultValue={settings.dailyLimit} className={field} />
          <span className="mt-1 block text-xs opacity-60">Superato il limite, l&apos;assistente risponde di scrivere via email. Ogni cliente può mandare al massimo 40 messaggi al giorno.</span>
        </label>
        <label className="block text-sm">
          <span className="font-medium">Note per l&apos;assistente</span>
          <textarea
            name="notes"
            rows={6}
            defaultValue={settings.notes}
            placeholder={"es. Dal 27 al 31 dicembre gli ordini partono il 2 gennaio.\nNon facciamo ritiro in negozio.\nSe chiedono di One Piece: arriva a febbraio."}
            className={field}
          />
          <span className="mt-1 block text-xs opacity-60">Informazioni o regole in più che l&apos;IA deve conoscere. Hanno la precedenza su quelle standard.</span>
        </label>
        <SubmitButton pending="Salvo…">Salva impostazioni</SubmitButton>
      </form>

      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        <section className="space-y-2">
          <h2 className="font-semibold">Conversazioni recenti</h2>
          {conversations.length === 0 && <p className="text-sm opacity-60">Ancora nessuna conversazione.</p>}
          <ul className="divide-y divide-black/10 rounded border border-black/10 text-sm">
            {conversations.map((c) => (
              <li key={c.id}>
                <Link href={`/admin/assistente?chat=${c.id}#chat`} className={`block px-3 py-2 hover:bg-black/5 ${chat === c.id ? "bg-black/5" : ""}`}>
                  <span className="flex justify-between gap-2">
                    <span className="font-medium">
                      {c.channel === "WHATSAPP" ? `WhatsApp ${c.contactName ?? ""} +${c.externalId}` : "Sito"}
                      {paused(c.pausedUntil) && <span className="ml-1 text-xs text-brand">(IA in pausa)</span>}
                    </span>
                    <span className="shrink-0 text-xs opacity-50">{when(c.updatedAt)}</span>
                  </span>
                  <span className="block truncate text-xs opacity-60">{c.messages[0]?.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section id="chat" className="space-y-3">
          {selected ? (
            <>
              <h2 className="font-semibold">
                {selected.channel === "WHATSAPP" ? `WhatsApp ${selected.contactName ?? ""} +${selected.externalId}` : "Chat del sito"} · iniziata{" "}
                {when(selected.createdAt)}
              </h2>
              <div className="max-h-[32rem] space-y-2 overflow-y-auto rounded border border-black/10 bg-black/[0.02] p-3 text-sm">
                {selected.messages.map((m) => (
                  <div key={m.id} className={m.role === "user" ? "" : "pl-8"}>
                    <p className="text-[11px] uppercase tracking-wide opacity-50">
                      {m.role === "user" ? "Cliente" : m.role === "owner" ? "Tu" : "IA"} · {when(m.createdAt)}
                    </p>
                    <p className={`whitespace-pre-wrap rounded px-3 py-2 ${m.role === "user" ? "bg-white" : m.role === "owner" ? "bg-green-600/10" : "bg-brand/10"}`}>{m.text}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {paused(selected.pausedUntil) ? (
                  <>
                    <span className="text-brand">IA in pausa fino a {when(selected.pausedUntil!)}</span>
                    <form action={setConversationPause}>
                      <input type="hidden" name="id" value={selected.id} />
                      <input type="hidden" name="hours" value="0" />
                      <SubmitButton pending="…" variant="outline">Riattiva l&apos;IA</SubmitButton>
                    </form>
                  </>
                ) : (
                  <form action={setConversationPause}>
                    <input type="hidden" name="id" value={selected.id} />
                    <input type="hidden" name="hours" value="24" />
                    <SubmitButton pending="…" variant="outline">Metti in pausa l&apos;IA per 24 ore</SubmitButton>
                  </form>
                )}
              </div>
              <form action={replyAsOwner} className="space-y-2">
                <input type="hidden" name="id" value={selected.id} />
                <textarea name="text" rows={3} required placeholder="Rispondi tu al cliente…" className={field} />
                <SubmitButton pending="Invio…">{selected.channel === "WHATSAPP" ? "Invia su WhatsApp" : "Salva risposta"}</SubmitButton>
                <p className="text-xs opacity-60">
                  Dopo una tua risposta l&apos;IA tace in questa chat per 12 ore. Su WhatsApp si può rispondere solo entro 24 ore dall&apos;ultimo messaggio del cliente.
                </p>
              </form>
            </>
          ) : (
            <p className="text-sm opacity-60">Scegli una conversazione per leggerla.</p>
          )}
        </section>
      </div>
    </div>
  );
}
