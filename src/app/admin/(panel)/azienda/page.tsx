import { companySettings, getCompany } from "@/lib/company";
import { saveCompany } from "@/app/actions/admin";
import { SubmitButton } from "../submit-button";

const field = "mt-1 w-full rounded border border-black/20 px-3 py-2 text-sm";

// Dati del venditore: compaiono nel footer, in Termini e Privacy e nel piede delle email.
export default async function CompanyPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const [{ ok }, saved, company] = await Promise.all([searchParams, companySettings(), getCompany()]);
  const v = (k: keyof typeof saved, fallback = "") => saved[k] ?? fallback;
  const rows: Array<{ key: keyof typeof saved; label: string; placeholder: string; hint?: string; type?: string }> = [
    { key: "legalName", label: "Ragione sociale (o nome e cognome)", placeholder: "es. Mario Rossi" },
    { key: "vat", label: "Partita IVA", placeholder: "es. 01234567890" },
    { key: "fiscalCode", label: "Codice fiscale (se diverso dalla P. IVA)", placeholder: "es. RSSMRA80A01E897X" },
    { key: "address", label: "Sede legale", placeholder: "es. Via Roma 1, 46100 Mantova (MN), Italia" },
    { key: "email", label: "Email di contatto per i clienti", placeholder: "es. info@pullosophy.it", type: "email", hint: "Usata nel footer, nelle pagine legali e come risposta alle email automatiche." },
    { key: "pec", label: "PEC (facoltativa)", placeholder: "es. pullosophy@pec.it", type: "email" },
    { key: "rea", label: "Numero REA (facoltativo)", placeholder: "es. MN-123456" },
    { key: "phone", label: "Telefono (facoltativo)", placeholder: "es. +39 333 1234567" },
    { key: "whatsapp", label: "WhatsApp (facoltativo)", placeholder: "es. 393331234567", hint: "Numero in formato internazionale senza + né spazi: attiva il pulsante “Scrivici su WhatsApp”." },
  ];
  return (
    <div className="max-w-2xl space-y-5">
      <h1 className="text-2xl font-bold">Dati aziendali</h1>
      {ok && <p className="rounded bg-green-600/15 px-3 py-2 text-sm">{ok}</p>}
      <p className="text-sm opacity-70">
        Questi dati compaiono nel footer del sito, nelle pagine Termini e Privacy e nel piede delle email. Finché ragione sociale, P. IVA e sede
        non sono compilate, il sito mostra “[da completare]”.
        {!company.ready && " Stato attuale: dati fiscali mancanti."}
      </p>
      <form action={saveCompany} className="space-y-4">
        {rows.map((r) => (
          <label key={r.key} className="block text-sm">
            <span className="font-medium">{r.label}</span>
            <input name={r.key} type={r.type ?? "text"} defaultValue={v(r.key)} placeholder={r.placeholder} className={field} />
            {r.hint && <span className="mt-1 block text-xs opacity-60">{r.hint}</span>}
          </label>
        ))}
        <label className="flex items-start gap-2 text-sm">
          <input name="forfettario" type="checkbox" defaultChecked={v("forfettario") === "1"} className="mt-1" />
          <span>
            <span className="font-medium">Regime forfettario</span>
            <span className="block text-xs opacity-60">
              Se attivo, nei Termini di vendita i prezzi sono indicati come finali senza IVA esposta, con il riferimento di legge (art. 1, commi 54-89, L. 190/2014).
            </span>
          </span>
        </label>
        <SubmitButton pending="Salvo…">Salva dati aziendali</SubmitButton>
      </form>
    </div>
  );
}
