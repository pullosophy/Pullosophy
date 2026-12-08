import { cache } from "react";
import { db } from "@/lib/db";

// Dati del venditore mostrati nel footer, nelle pagine legali e nelle email.
// Si compilano da Admin → Dati aziendali (tabella Setting); in mancanza valgono le variabili d'ambiente COMPANY_*,
// e in mancanza di quelle restano i segnaposto "[da completare]".
export type Company = {
  brand: string;
  legalName: string;
  vat: string;
  fiscalCode: string;
  address: string;
  email: string;
  pec: string;
  rea: string;
  phone: string;
  whatsapp: string; // formato internazionale senza + ne' spazi (es. 393331234567). Vuoto = nessun pulsante.
  forfettario: boolean; // regime forfettario: IVA non applicata (dicitura nei termini)
  city: string;
  ready: boolean; // dati fiscali reali presenti: il footer li mostra
};

export const COMPANY_KEYS = ["legalName", "vat", "fiscalCode", "address", "email", "pec", "rea", "phone", "whatsapp", "forfettario"] as const;
export type CompanyKey = (typeof COMPANY_KEYS)[number];

const PLACEHOLDER = {
  legalName: "[da completare: ragione sociale o nome e cognome]",
  vat: "[da completare: Partita IVA]",
  address: "[da completare: via e numero civico], Mantova (MN), Italia",
};

// Dati dell'impresa dal Registro Imprese (dicembre 2026): valgono finche' l'admin non li cambia da "Dati aziendali"
// o non vengono impostate le variabili COMPANY_*. Sono dati pubblici, gli stessi mostrati nel footer.
const fromEnv: Record<CompanyKey, string> = {
  legalName: process.env.COMPANY_LEGAL_NAME ?? "Agovino Girolamo",
  vat: process.env.COMPANY_VAT ?? "02802560207",
  fiscalCode: process.env.COMPANY_FISCAL_CODE ?? "",
  address: process.env.COMPANY_ADDRESS ?? "Via Martiri della Libertà 28, 46010 Curtatone (MN), Italia",
  email: process.env.COMPANY_EMAIL ?? "pullosophy.tcg@gmail.com",
  pec: process.env.COMPANY_PEC ?? "girolamo.agovino@ultracert.it",
  rea: process.env.COMPANY_REA ?? "MN-344769",
  phone: process.env.COMPANY_PHONE ?? "+39 346 183 0501",
  whatsapp: process.env.COMPANY_WHATSAPP ?? "393461830501",
  forfettario: process.env.COMPANY_FORFETTARIO ?? "1",
};

function build(values: Partial<Record<CompanyKey, string>>): Company {
  const v = (k: CompanyKey) => (values[k] ?? "").trim() || fromEnv[k].trim();
  const legalName = v("legalName") || PLACEHOLDER.legalName;
  const vat = v("vat") || PLACEHOLDER.vat;
  const address = v("address") || PLACEHOLDER.address;
  return {
    brand: "Pullosophy",
    legalName,
    vat,
    fiscalCode: v("fiscalCode"),
    address,
    email: v("email") || "info@pullosophy.it",
    pec: v("pec"),
    rea: v("rea"),
    phone: v("phone"),
    whatsapp: v("whatsapp").replace(/[^0-9]/g, ""),
    forfettario: ["1", "true", "si", "sì", "on"].includes(v("forfettario").toLowerCase()),
    city: "Mantova",
    ready: !legalName.startsWith("[") && !vat.startsWith("[") && !address.startsWith("["),
  };
}

// Valori salvati dall'admin (vuoto se la tabella non esiste ancora o il DB non risponde: il sito non deve cadere).
export const companySettings = cache(async (): Promise<Partial<Record<CompanyKey, string>>> => {
  try {
    const rows = await db.setting.findMany({ where: { key: { in: [...COMPANY_KEYS] } } });
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  } catch (err) {
    console.error("[company] lettura impostazioni:", err);
    return {};
  }
});

export const getCompany = cache(async (): Promise<Company> => build(await companySettings()));

export const whatsappUrl = (c: Pick<Company, "whatsapp">, text?: string) =>
  c.whatsapp ? `https://wa.me/${c.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ""}` : null;

// Profili social mostrati nel footer.
export const socials = [
  { name: "Instagram", handle: "@pullosophy_tcg", url: "https://www.instagram.com/pullosophy_tcg/" },
  { name: "TikTok", handle: "@pullosophy", url: "https://www.tiktok.com/@pullosophy" },
];

// Finché Stripe e' in modalita' test (chiave sk_test_) il sito mostra la striscia "negozio in apertura".
export const previewMode = !process.env.STRIPE_SECRET_KEY || process.env.STRIPE_SECRET_KEY.startsWith("sk_test_");
