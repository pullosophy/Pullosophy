import { db } from "@/lib/db";
import { companyDataReady, company, previewMode } from "@/lib/company";

export type LaunchCheck = { label: string; ok: boolean; hint: string };

// Stato delle cose che devono essere pronte prima di aprire davvero il negozio (Admin → Riepilogo).
export async function launchChecks(): Promise<LaunchCheck[]> {
  const [published, zones] = await Promise.all([
    db.listing.count({ where: { published: true, stock: { gt: 0 } } }),
    db.shippingZone.count(),
  ]);
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const stripeKey = process.env.STRIPE_SECRET_KEY ?? "";
  const vercelEnv = "Vercel → Settings → Environment Variables, poi Redeploy";
  return [
    { label: "Prodotti in vendita", ok: published > 0, hint: published > 0 ? `${published} online` : "Carica i prodotti da “Carico rapido”" },
    { label: "Zone di spedizione", ok: zones > 0, hint: zones > 0 ? `${zones} zone` : "Aggiungi almeno una zona in Admin → Spedizioni" },
    {
      label: "Dati fiscali (ragione sociale, P. IVA, indirizzo)",
      ok: companyDataReady && !company.address.includes("[da completare"),
      hint: `COMPANY_LEGAL_NAME, COMPANY_VAT, COMPANY_ADDRESS su ${vercelEnv}`,
    },
    { label: "Email di contatto", ok: !!process.env.COMPANY_EMAIL, hint: `COMPANY_EMAIL su ${vercelEnv}` },
    {
      label: "Pagamenti Stripe in modalità live",
      ok: !previewMode,
      hint: stripeKey ? "La chiave è ancora di test (sk_test_): sostituiscila con quella live (sk_live_) e aggiorna STRIPE_WEBHOOK_SECRET con il webhook live" : "Manca STRIPE_SECRET_KEY",
    },
    { label: "Webhook Stripe", ok: !!process.env.STRIPE_WEBHOOK_SECRET, hint: "STRIPE_WEBHOOK_SECRET (endpoint /api/stripe/webhook)" },
    { label: "Email automatiche (Resend)", ok: !!process.env.RESEND_API_KEY, hint: "RESEND_API_KEY" },
    {
      label: "Mittente email con dominio proprio",
      ok: !!process.env.EMAIL_FROM,
      hint: "EMAIL_FROM (es. Pullosophy <ordini@pullosophy.it>) dopo aver verificato il dominio su Resend: senza, le email arrivano solo a te",
    },
    {
      label: "Dominio del sito",
      ok: !!site && !site.includes("vercel.app") && !site.includes("localhost"),
      hint: "Collega il dominio su Vercel → Domains e imposta NEXT_PUBLIC_SITE_URL (es. https://pullosophy.it)",
    },
    { label: "Foto caricabili (Vercel Blob)", ok: !!process.env.BLOB_READ_WRITE_TOKEN, hint: "BLOB_READ_WRITE_TOKEN" },
    { label: "Aggiornamento notturno prezzi (cron)", ok: !!process.env.CRON_SECRET, hint: "CRON_SECRET" },
    { label: "WhatsApp (facoltativo)", ok: !!company.whatsapp, hint: "COMPANY_WHATSAPP, numero senza + (es. 393331234567)" },
  ];
}
