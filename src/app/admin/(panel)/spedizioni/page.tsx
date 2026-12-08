import { db } from "@/lib/db";
import { deleteShippingZone, saveShippingZone } from "@/app/actions/admin";
import { SubmitButton } from "../submit-button";

const field = "rounded border border-black/20 px-3 py-2 text-sm";
const eur = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2));

// Zone di spedizione: costo per gruppo di Paesi e soglia di spedizione gratuita. Usate dal carrello e dalla pagina /spedizioni.
export default async function ShippingZonesPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { ok } = await searchParams;
  const zones = await db.shippingZone.findMany({ orderBy: { baseCents: "asc" } });
  const names = new Intl.DisplayNames(["it"], { type: "region" });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Spedizioni</h1>
      {ok && <p className={`rounded px-3 py-2 text-sm ${ok.startsWith("Errore") ? "bg-red-600/15" : "bg-green-600/15"}`}>{ok}</p>}
      <p className="text-sm opacity-70">
        Ogni zona raggruppa dei Paesi (codici a 2 lettere separati da virgola, es. <code>FR, DE, ES</code>) con un costo fisso e, se vuoi, una
        soglia sopra la quale la spedizione è gratis. Un Paese che non compare in nessuna zona non può ordinare. Le modifiche valgono subito nel
        carrello e nella pagina “Spedizioni”.
      </p>
      <div className="space-y-3">
        {zones.map((z) => (
          <form key={z.id} action={saveShippingZone} className="grid gap-3 rounded-lg border border-black/10 p-4 md:grid-cols-[1fr_2fr_auto_auto_auto_auto] md:items-end">
            <input type="hidden" name="id" value={z.id} />
            <label className="block text-sm">
              <span className="font-medium">Nome zona</span>
              <input name="name" defaultValue={z.name} required className={`${field} mt-1 w-full`} />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Paesi</span>
              <input name="countries" defaultValue={z.countries.join(", ")} required className={`${field} mt-1 w-full`} />
              <span className="mt-1 block text-xs opacity-60">{z.countries.map((c) => names.of(c) ?? c).join(", ")}</span>
            </label>
            <label className="block text-sm">
              <span className="font-medium">Costo €</span>
              <input name="base" type="number" step="0.01" min="0" defaultValue={eur(z.baseCents)} required className={`${field} mt-1 w-24`} />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Gratis sopra €</span>
              <input name="freeOver" type="number" step="0.01" min="0.01" defaultValue={eur(z.freeOverCents)} placeholder="mai" className={`${field} mt-1 w-24`} />
            </label>
            <SubmitButton pending="Salvo…">Salva</SubmitButton>
            <button formAction={deleteShippingZone} className="text-sm text-brand underline-offset-4 hover:underline" formNoValidate>
              Elimina
            </button>
          </form>
        ))}
      </div>
      <form action={saveShippingZone} className="grid gap-3 rounded-lg border border-dashed border-black/20 p-4 md:grid-cols-[1fr_2fr_auto_auto_auto] md:items-end">
        <p className="text-sm font-semibold md:col-span-5">Nuova zona</p>
        <label className="block text-sm">
          <span className="font-medium">Nome zona</span>
          <input name="name" placeholder="es. Regno Unito" required className={`${field} mt-1 w-full`} />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Paesi</span>
          <input name="countries" placeholder="es. GB" required className={`${field} mt-1 w-full`} />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Costo €</span>
          <input name="base" type="number" step="0.01" min="0" required className={`${field} mt-1 w-24`} />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Gratis sopra €</span>
          <input name="freeOver" type="number" step="0.01" min="0.01" placeholder="mai" className={`${field} mt-1 w-24`} />
        </label>
        <SubmitButton pending="Salvo…">Aggiungi</SubmitButton>
      </form>
    </div>
  );
}
