"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { bulkSealed, type BulkResult } from "@/app/actions/bulk";
import { languageLabels } from "@/lib/labels";

type Template = {
  key: string;
  sealedType: string;
  label: string;
  title: string;
  images: string[];
  thumb?: string;
  officialId?: number;
};
type Existing = { title: string; stock: number; language: string };
type Row = { qty: string; price: string; title: string };

const cell = "rounded border border-black/20 px-2 py-1 text-sm";

export function QuickSealed({
  setId,
  setName,
  templates: standard,
  official = [],
  existing,
}: {
  setId: string;
  setName: string;
  templates: Template[];
  official?: Template[];
  existing: Existing[];
}) {
  const templates = [...standard, ...official];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [language, setLanguage] = useState("it");
  const [publish, setPublish] = useState(true);
  const [result, setResult] = useState<BulkResult | null>(null);
  const [rows, setRows] = useState<Record<string, Row>>({});

  const row = (t: Template): Row =>
    rows[t.key] ?? { qty: "", price: "", title: t.title };
  const update = (t: Template, patch: Partial<Row>) =>
    setRows((r) => ({ ...r, [t.key]: { ...row(t), ...patch } }));

  const selected = templates
    .map((t) => ({ t, r: row(t) }))
    .filter(({ r }) => Number(r.qty) > 0)
    .map(({ t, r }) => ({
      setId,
      sealedType: t.sealedType,
      title: r.title.trim(),
      language,
      qty: Math.floor(Number(r.qty)),
      priceCents: Math.round(Number(r.price.replace(",", ".")) * 100),
      images: t.images,
      officialId: t.officialId,
    }));
  const invalid = selected.filter((s) => !(s.priceCents > 0) || !s.title);

  const submit = () =>
    start(async () => {
      setResult(null);
      const r = await bulkSealed({ rows: selected, publish });
      setResult(r);
      if (!r.error) {
        setRows({});
        router.refresh();
      }
    });

  const renderRow = (t: Template) => {
    const r = row(t);
    const active = Number(r.qty) > 0;
    const same = existing.filter(
      (e) => e.title.toLowerCase() === r.title.trim().toLowerCase(),
    );
    const stock = same.reduce((s, e) => s + e.stock, 0);
    return (
      <tr key={t.key} className={active ? "bg-green-600/10" : ""}>
        <td className="px-3 py-1.5 font-medium">
          <span className="flex items-center gap-2">
            {t.thumb && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={t.thumb}
                alt=""
                loading="lazy"
                className="h-12 w-12 shrink-0 rounded bg-white object-contain"
              />
            )}
            <span className={t.thumb ? "text-xs font-normal" : ""}>
              {t.label}
            </span>
          </span>
          {t.images.length > 0 && (
            <span className="ml-2 rounded bg-black/10 px-1.5 text-xs">
              foto pronte
            </span>
          )}
        </td>
        <td className="px-3 py-1.5">
          <input
            value={r.title}
            onChange={(e) => update(t, { title: e.target.value })}
            className={`${cell} w-full min-w-64`}
          />
        </td>
        <td className="px-3 py-1.5 text-xs">
          {stock > 0 ? (
            <span className="rounded bg-black/10 px-2 py-0.5">{stock} pz</span>
          ) : (
            <span className="opacity-40">—</span>
          )}
        </td>
        <td className="px-3 py-1.5">
          <input
            type="number"
            min="0"
            inputMode="numeric"
            value={r.qty}
            onChange={(e) => update(t, { qty: e.target.value })}
            className={`${cell} w-20`}
          />
        </td>
        <td className="px-3 py-1.5">
          <input
            type="text"
            inputMode="decimal"
            value={r.price}
            onChange={(e) => update(t, { price: e.target.value })}
            className={`${cell} w-24 ${active && !(Number(r.price.replace(",", ".")) > 0) ? "border-brand" : ""}`}
          />
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4 rounded-lg bg-muted p-4 text-sm">
        <label className="block">
          <span className="font-medium">Lingua</span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="mt-1 block rounded border border-black/20 px-3 py-2"
          >
            {Object.entries(languageLabels).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2">
          <input
            type="checkbox"
            checked={publish}
            onChange={(e) => setPublish(e.target.checked)}
          />
          Metti subito online
        </label>
        <span className="pb-2 opacity-70">
          I prodotti della lista “ufficiali” vengono messi in vendita già con la
          loro foto. Per gli altri la foto si aggiunge da 📷 Foto sigillati.
        </span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-black/10">
        <table className="w-full text-sm">
          <thead className="bg-black/5 text-left text-xs uppercase tracking-wide">
            <tr>
              <th className="px-3 py-2">Formato</th>
              <th className="px-3 py-2">Titolo nel negozio</th>
              <th className="px-3 py-2">Già in vendita</th>
              <th className="px-3 py-2">Quantità</th>
              <th className="px-3 py-2">Prezzo €</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/10">
            {standard.map(renderRow)}
            {official.length > 0 && (
              <tr className="bg-brand/5">
                <td
                  colSpan={5}
                  className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-brand"
                >
                  Prodotti ufficiali di questa espansione · con foto
                </td>
              </tr>
            )}
            {official.map(renderRow)}
          </tbody>
        </table>
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-4 border-t border-black/10 bg-background py-3">
        <button
          onClick={submit}
          disabled={pending || selected.length === 0 || invalid.length > 0}
          className="rounded bg-foreground px-5 py-2 font-medium text-background disabled:opacity-50"
        >
          {pending
            ? "Salvo…"
            : `Metti in vendita ${selected.length} ${selected.length === 1 ? "prodotto" : "prodotti"} di ${setName}`}
        </button>
        {invalid.length > 0 && (
          <span className="text-sm text-brand">
            Manca prezzo o titolo su {invalid.length}{" "}
            {invalid.length === 1 ? "riga" : "righe"}.
          </span>
        )}
        {result && (
          <span
            className={`rounded px-3 py-1 text-sm ${result.error ? "bg-red-600/15" : "bg-green-600/15"}`}
          >
            {result.error ??
              `Fatto: ${result.created} nuovi prodotti, ${result.updated} aggiornati${result.photos ? `, ${result.photos} con foto ufficiale` : ""}.`}
          </span>
        )}
        {result && !result.error && (
          <Link
            href="/admin/prodotti/foto-sigillati"
            className="text-sm font-medium text-brand underline"
          >
            📷 Aggiungi le foto ufficiali
          </Link>
        )}
      </div>
    </div>
  );
}
