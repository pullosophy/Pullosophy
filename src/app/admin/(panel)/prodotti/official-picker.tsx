"use client";

import { useEffect, useState } from "react";

type Candidate = { productId: number; name: string; thumb: string; score: number; group: string };
type Data = { groups: { id: number; name: string }[]; candidates: Candidate[]; allGroups?: { id: number; name: string }[]; error?: string };

// Mostra le foto ufficiali che somigliano al prodotto; un tocco su una foto la sceglie.
// `query`: "listingId=…" oppure "setId=…&title=…&sealedType=…".
export function OfficialPicker({
  query,
  onChoose,
  limit = 8,
}: {
  query: string;
  onChoose: (c: Candidate) => Promise<string | null>; // restituisce un messaggio di errore oppure null
  limit?: number;
}) {
  const [groupId, setGroupId] = useState<string>("");
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const extra = groupId ? `&groupId=${groupId}&withGroups=1` : "";
    fetch(`/admin/foto-ufficiali?${query}${extra}`)
      .then((r) => r.json() as Promise<Data>)
      .then((d) => alive && setData(d))
      .catch(() => alive && setData({ groups: [], candidates: [], error: "Catalogo foto non raggiungibile" }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [query, groupId]);

  const pick = async (c: Candidate) => {
    setBusy(c.productId);
    setError(null);
    const err = await onChoose(c);
    if (err) setError(err);
    setBusy(null);
  };

  const askGroups = () => {
    if (data?.allGroups) return;
    fetch(`/admin/foto-ufficiali?${query}&withGroups=1`)
      .then((r) => r.json() as Promise<Data>)
      .then((d) => setData((old) => (old ? { ...old, allGroups: d.allGroups } : d)));
  };

  if (loading) return <p className="text-sm opacity-60">Cerco le foto ufficiali…</p>;
  if (data?.error) return <p className="text-sm text-red-600">{data.error}</p>;
  const list = (data?.candidates ?? []).slice(0, showAll ? 40 : limit);

  return (
    <div className="space-y-2">
      {list.length === 0 ? (
        <p className="text-sm opacity-70">Nessuna foto trovata per questa espansione. Scegli l&apos;espansione qui sotto.</p>
      ) : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-8">
          {list.map((c) => (
            <li key={c.productId}>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => pick(c)}
                title={c.name}
                className={`flex w-full flex-col items-center gap-1 rounded-lg border bg-white p-1.5 text-left text-[11px] leading-tight hover:border-brand disabled:opacity-50 ${c.score >= 10 ? "border-black/20" : "border-black/10"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.thumb} alt="" loading="lazy" className="aspect-square w-full object-contain" />
                <span className="line-clamp-2 w-full">{busy === c.productId ? "Salvo…" : c.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        {(data?.candidates.length ?? 0) > limit && (
          <button type="button" className="underline" onClick={() => setShowAll((v) => !v)}>
            {showAll ? "Mostra meno" : `Mostra tutti (${data!.candidates.length})`}
          </button>
        )}
        <span className="opacity-60">Espansione: {data?.groups.map((g) => g.name).join(", ") || "non trovata"}</span>
        <select
          value={groupId}
          onFocus={askGroups}
          onChange={(e) => setGroupId(e.target.value)}
          className="max-w-56 rounded border border-black/20 bg-transparent px-1 py-0.5"
        >
          <option value="">Cambia espansione…</option>
          {data?.allGroups?.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
