"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { bulkSingles, type BulkResult } from "@/app/actions/bulk";
import { conditionLabels, languageLabels } from "@/lib/labels";

type Card = {
  id: string;
  name: string;
  number: string;
  rarity: string | null;
  imageSmall: string | null;
  cmTrendCents: number | null;
  cmLowCents: number | null;
  cmUrl: string | null;
  listings: { stock: number; condition: string | null; language: string; priceCents: number }[];
};

type Row = { qty: string; price: string; condition: string; touched: boolean };

const eur = (c: number) => (c / 100).toLocaleString("it-IT", { style: "currency", currency: "EUR" });
const cell = "w-20 rounded border border-black/20 px-2 py-1 text-sm";

// Prezzo suggerito: riferimento Cardmarket + ricarico, arrotondato ai 5 centesimi (minimo 0,10 €).
// Link alla carta su Cardmarket (ricerca per nome e numero), per controllare a mano i prezzi dei venditori.
function cardmarketLink(c: Card) {
  return (
    c.cmUrl ??
    `https://www.cardmarket.com/it/Pokemon/Products/Search?searchString=${encodeURIComponent(`${c.name} ${c.number}`)}`
  );
}

function suggested(cm: number | null, markupPct: number) {
  if (!cm) return "";
  const cents = Math.max(10, Math.round((cm * (1 + markupPct / 100)) / 5) * 5);
  return (cents / 100).toFixed(2);
}

export function QuickSingles({ setName, cards }: { setName: string; cards: Card[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [markup, setMarkup] = useState("0");
  const [language, setLanguage] = useState("it");
  const [defaultCondition, setDefaultCondition] = useState("NEAR_MINT");
  const [publish, setPublish] = useState(true);
  const [replace, setReplace] = useState(false);
  const [result, setResult] = useState<BulkResult | null>(null);
  const [rows, setRows] = useState<Record<string, Row>>({});

  const pct = Number(markup) || 0;
  const row = (c: Card): Row =>
    rows[c.id] ?? { qty: "", price: suggested(c.cmTrendCents, pct), condition: defaultCondition, touched: false };
  const update = (c: Card, patch: Partial<Row>) => setRows((r) => ({ ...r, [c.id]: { ...row(c), ...patch, touched: true } }));

  // Cambiando il ricarico si aggiornano i prezzi non modificati a mano.
  const applyMarkup = (value: string) => {
    setMarkup(value);
    const p = Number(value) || 0;
    setRows((r) => {
      const next = { ...r };
      for (const c of cards) if (next[c.id] && !next[c.id].touched) next[c.id] = { ...next[c.id], price: suggested(c.cmTrendCents, p) };
      return next;
    });
  };

  const selected = useMemo(
    () =>
      cards
        .map((c) => ({ c, r: row(c) }))
        .filter(({ r }) => Number(r.qty) > 0)
        .map(({ c, r }) => ({
          cardId: c.id,
          condition: r.condition,
          language,
          qty: Math.floor(Number(r.qty)),
          priceCents: Math.round(Number(r.price.replace(",", ".")) * 100),
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, cards, language, defaultCondition],
  );
  const invalid = selected.filter((s) => !(s.priceCents > 0));
  const total = selected.reduce((sum, s) => sum + s.qty, 0);

  const submit = () =>
    start(async () => {
      setResult(null);
      const r = await bulkSingles({ rows: selected, publish, replace });
      setResult(r);
      if (!r.error) {
        setRows({});
        router.refresh();
      }
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4 rounded-lg bg-muted p-4 text-sm">
        <label className="block">
          <span className="font-medium">Lingua delle carte</span>
          <select value={language} onChange={(e) => setLanguage(e.target.value)} className="mt-1 block rounded border border-black/20 px-3 py-2">
            {Object.entries(languageLabels).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="font-medium">Condizione predefinita</span>
          <select
            value={defaultCondition}
            onChange={(e) => {
              setDefaultCondition(e.target.value);
              setRows((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { ...v, condition: e.target.value }])));
            }}
            className="mt-1 block rounded border border-black/20 px-3 py-2"
          >
            {Object.entries(conditionLabels).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="font-medium">Ricarico sul prezzo Cardmarket</span>
          <span className="mt-1 flex items-center gap-1">
            <input type="number" step="1" value={markup} onChange={(e) => applyMarkup(e.target.value)} className="w-20 rounded border border-black/20 px-3 py-2" />
            <span>%</span>
          </span>
        </label>
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
          Metti subito online (altrimenti restano bozze)
        </label>
        <label className="flex items-center gap-2 pb-2" title="Utile per correggere: la quantita' che scrivi sostituisce quella in magazzino">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          Sostituisci la quantità (non sommarla a quella già in vendita)
        </label>
      </div>

      <div className="overflow-x-auto rounded-lg border border-black/10">
        <table className="w-full text-sm">
          <thead className="bg-black/5 text-left text-xs uppercase tracking-wide">
            <tr>
              <th className="px-3 py-2">Carta</th>
              <th className="px-3 py-2">Rarità</th>
              <th className="px-3 py-2 text-right">Cardmarket</th>
              <th className="px-3 py-2">Già in vendita</th>
              <th className="px-3 py-2">Quantità</th>
              <th className="px-3 py-2">Prezzo €</th>
              <th className="px-3 py-2">Condizione</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/10">
            {cards.map((c) => {
              const r = row(c);
              const active = Number(r.qty) > 0;
              const stock = c.listings.reduce((s, l) => s + l.stock, 0);
              return (
                <tr key={c.id} className={active ? "bg-green-600/10" : ""}>
                  <td className="px-3 py-1.5">
                    <div className="flex items-center gap-2">
                      {c.imageSmall ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.imageSmall} alt="" loading="lazy" className="h-12 w-9 rounded object-cover" />
                      ) : (
                        <span className="h-12 w-9 rounded bg-black/10" />
                      )}
                      <span>
                        <span className="font-medium">{c.name}</span>
                        <span className="block text-xs opacity-60">
                          {c.number} · {setName}
                        </span>
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-1.5 text-xs opacity-70">{c.rarity ?? "—"}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {c.cmTrendCents ? eur(c.cmTrendCents) : <span className="opacity-40">n.d.</span>}
                    {c.cmLowCents ? <span className="block text-xs opacity-50">min {eur(c.cmLowCents)}</span> : null}
                    <a
                      href={cardmarketLink(c)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-xs text-brand underline"
                      title="Apri la carta su Cardmarket per controllare i prezzi dei venditori"
                    >
                      Cardmarket ↗
                    </a>
                  </td>
                  <td className="px-3 py-1.5 text-xs">
                    {stock > 0 ? (
                      <span className="rounded bg-black/10 px-2 py-0.5">
                        {stock} pz{c.listings[0] ? ` · ${eur(Math.min(...c.listings.map((l) => l.priceCents)))}` : ""}
                      </span>
                    ) : (
                      <span className="opacity-40">—</span>
                    )}
                  </td>
                  <td className="px-3 py-1.5">
                    <input type="number" min="0" max="999" inputMode="numeric" value={r.qty} onChange={(e) => update(c, { qty: e.target.value })} className={cell} />
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={r.price}
                      onChange={(e) => update(c, { price: e.target.value })}
                      placeholder={c.cmTrendCents ? "" : "scrivi"}
                      className={`${cell} ${active && !(Number(r.price.replace(",", ".")) > 0) ? "border-brand" : ""}`}
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <select value={r.condition} onChange={(e) => update(c, { condition: e.target.value })} className="rounded border border-black/20 px-2 py-1 text-sm">
                      {Object.entries(conditionLabels).map(([v, l]) => (
                        <option key={v} value={v}>{l}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-4 border-t border-black/10 bg-background py-3">
        <button
          onClick={submit}
          disabled={pending || selected.length === 0 || invalid.length > 0}
          className="rounded bg-foreground px-5 py-2 font-medium text-background disabled:opacity-50"
        >
          {pending ? "Salvo…" : `Metti in vendita ${selected.length} ${selected.length === 1 ? "carta" : "carte"} (${total} copie)`}
        </button>
        {invalid.length > 0 && <span className="text-sm text-brand">Manca il prezzo su {invalid.length} {invalid.length === 1 ? "riga" : "righe"}.</span>}
        {result && (
          <span className={`rounded px-3 py-1 text-sm ${result.error ? "bg-red-600/15" : "bg-green-600/15"}`}>
            {result.error ?? `Fatto: ${result.created} nuovi prodotti, ${result.updated} aggiornati.`}
          </span>
        )}
      </div>
    </div>
  );
}
