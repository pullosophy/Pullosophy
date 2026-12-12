import Link from "next/link";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/format";
import { conditionLabels, languageLabels } from "@/lib/labels";
import { removeDuplicate, setStock } from "@/app/actions/duplicates";

// Pagina per sistemare i doppioni: prodotti uguali (stessa carta, condizione e lingua) e quantita' gonfiate
// da un Carico rapido ripetuto.

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1));
// Due espansioni sono "la stessa" se una contiene tutte le parole dell'altra ("30th Classic Collection" e
// "30th Celebration: Classic Collection").
function sameSet(a: string, b: string) {
  if (a === b) return true;
  const wa = words(a);
  const wb = words(b);
  const [small, big] = wa.size <= wb.size ? [wa, wb] : [wb, wa];
  return small.size > 0 && [...small].every((w) => big.has(w));
}

type Row = Awaited<ReturnType<typeof load>>[number];
async function load(where: object = {}) {
  return db.listing.findMany({
    where: { kind: "SINGLE", ...where },
    select: {
      id: true,
      title: true,
      stock: true,
      priceCents: true,
      condition: true,
      language: true,
      published: true,
      createdAt: true,
      cardId: true,
      card: { select: { name: true, number: true, imageSmall: true } },
      set: { select: { id: true, name: true } },
      _count: { select: { orderItems: true } },
    },
    orderBy: { createdAt: "asc" },
  });
}

function groupDuplicates(rows: Row[]) {
  const byKey = new Map<string, Row[]>();
  for (const r of rows) {
    if (!r.card) continue;
    const key = `${norm(r.card.name)}|${r.card.number.replace(/^0+/, "")}|${r.condition}|${r.language}`;
    byKey.set(key, [...(byKey.get(key) ?? []), r]);
  }
  const groups: Row[][] = [];
  for (const list of byKey.values()) {
    // Dentro lo stesso nome+numero separiamo le espansioni diverse (es. Pikachu 025 di due set diversi).
    const clusters: Row[][] = [];
    for (const r of list) {
      const c = clusters.find((g) => g[0].cardId === r.cardId || sameSet(g[0].set?.name ?? "", r.set?.name ?? ""));
      if (c) c.push(r);
      else clusters.push([r]);
    }
    groups.push(...clusters.filter((g) => g.length > 1));
  }
  return groups;
}

function ListingRow({ l, showDelete }: { l: Row; showDelete: boolean }) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-2">
      {l.card?.imageSmall ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={l.card.imageSmall} alt="" loading="lazy" className="h-12 w-9 rounded object-cover" />
      ) : (
        <span className="h-12 w-9 rounded bg-black/10" />
      )}
      <div className="min-w-0 flex-1">
        <Link href={`/admin/prodotti/${l.id}`} className="font-medium underline-offset-4 hover:underline">
          {l.card ? `${l.card.name} ${l.card.number}` : l.title}
        </Link>
        <p className="text-xs opacity-60">
          {l.set?.name ?? "—"} · {l.condition ? conditionLabels[l.condition] : "—"} · {languageLabels[l.language] ?? l.language} ·{" "}
          {formatPrice(l.priceCents)} · inserito il {l.createdAt.toLocaleDateString("it-IT")}
          {l.published ? "" : " · nascosto"}
          {l._count.orderItems ? ` · ${l._count.orderItems} ordini` : ""}
        </p>
      </div>
      <form action={setStock} className="flex items-center gap-2">
        <input type="hidden" name="id" value={l.id} />
        <label className="text-xs opacity-70" htmlFor={`s-${l.id}`}>Quantità</label>
        <input id={`s-${l.id}`} name="stock" type="number" min={0} max={9999} defaultValue={l.stock} className="w-20 rounded border border-black/20 px-2 py-1" />
        <button className="rounded border border-black/20 px-3 py-1 text-sm">Salva</button>
      </form>
      {showDelete && (
        <form action={removeDuplicate}>
          <input type="hidden" name="id" value={l.id} />
          <button className="rounded bg-brand px-3 py-1 text-sm font-medium text-white">Elimina</button>
        </form>
      )}
    </li>
  );
}

export default async function DuplicatesPage({ searchParams }: { searchParams: Promise<{ set?: string }> }) {
  const { set: setId } = await searchParams;
  const all = await load();
  const groups = groupDuplicates(all);
  const sets = new Map<string, { name: string; count: number }>();
  for (const l of all) if (l.set) sets.set(l.set.id, { name: l.set.name, count: (sets.get(l.set.id)?.count ?? 0) + 1 });
  const ofSet = setId ? all.filter((l) => l.set?.id === setId).sort((a, b) => (a.card?.number ?? "").localeCompare(b.card?.number ?? "", "it", { numeric: true })) : [];

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <Link href="/admin/prodotti" className="text-sm underline">← Prodotti</Link>
        <h1 className="text-2xl font-bold">Doppioni e quantità</h1>
        <p className="text-sm opacity-70">
          Qui sistemi i prodotti caricati due volte. Il Carico rapido, se la carta è già in vendita con la stessa condizione e lingua,
          non crea un secondo prodotto ma <b>somma la quantità</b>: in quel caso correggi il numero e premi Salva.
          “Elimina” cancella il prodotto (se è già stato ordinato lo nasconde e mette la quantità a zero).
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Prodotti doppi ({groups.length})</h2>
        {groups.length === 0 ? (
          <p className="rounded bg-green-600/15 px-3 py-2 text-sm">Nessun prodotto doppio trovato: stessa carta, condizione e lingua compaiono una volta sola.</p>
        ) : (
          groups.map((g) => (
            <div key={g[0].id} className="rounded-lg border border-black/10 px-4">
              <p className="pt-3 text-xs font-medium opacity-60">Tieni il primo (il più vecchio) ed elimina gli altri, dopo aver messo la quantità giusta.</p>
              <ul className="divide-y divide-black/10">
                {g.map((l, i) => (
                  <ListingRow key={l.id} l={l} showDelete={i > 0} />
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Controlla le quantità di un&apos;espansione</h2>
        <form className="flex flex-wrap items-end gap-3">
          <select name="set" defaultValue={setId ?? ""} className="rounded border border-black/20 px-3 py-2">
            <option value="">Scegli l&apos;espansione…</option>
            {[...sets.entries()]
              .sort((a, b) => a[1].name.localeCompare(b[1].name))
              .map(([id, s]) => (
                <option key={id} value={id}>
                  {s.name} ({s.count})
                </option>
              ))}
          </select>
          <button className="rounded bg-foreground px-4 py-2 text-sm font-medium text-background">Mostra</button>
        </form>
        {ofSet.length > 0 && (
          <ul className="divide-y divide-black/10">
            {ofSet.map((l) => (
              <ListingRow key={l.id} l={l} showDelete />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
