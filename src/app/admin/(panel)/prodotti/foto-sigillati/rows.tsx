"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { applyOfficialImage, autoOfficialImage, clearImages } from "@/app/actions/official-images";
import { OfficialPicker } from "../official-picker";

type Row = { id: string; title: string; info: string; image: string | null };
type Status = { kind: "done" | "unsure" | "none" | "error"; text: string };

export function PhotoRows({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const missing = rows.filter((r) => !r.image);

  const runAuto = async () => {
    setRunning(true);
    setProgress(0);
    for (const [i, r] of missing.entries()) {
      const res = await autoOfficialImage(r.id);
      const text =
        res.status === "done" ? `Foto messa: ${res.name ?? ""}` : res.status === "unsure" ? "Più foto possibili: scegli tu" : res.status === "none" ? "Nessuna foto trovata" : (res.error ?? "Errore");
      setStatus((s) => ({ ...s, [r.id]: { kind: res.status, text } }));
      setProgress(i + 1);
    }
    setRunning(false);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={runAuto}
            disabled={running}
            className="rounded-full bg-brand px-5 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {running ? `Cerco… ${progress}/${missing.length}` : `Metti le foto in automatico (${missing.length} senza foto)`}
          </button>
          <span className="text-xs opacity-60">Mette la foto solo quando è sicuro che sia il prodotto giusto.</span>
        </div>
      )}
      <ul className="divide-y divide-black/10">
        {rows.map((r) => {
          const st = status[r.id];
          const isOpen = open === r.id || (!r.image && st?.kind !== "done" && !running && st !== undefined);
          return (
            <li key={r.id} className="space-y-3 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded border border-black/10 bg-white">
                  {r.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.image} alt="" className="max-h-full max-w-full object-contain" />
                  ) : (
                    <span className="text-[10px] opacity-40">senza foto</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <Link href={`/admin/prodotti/${r.id}`} className="font-medium hover:underline">
                    {r.title}
                  </Link>
                  <p className="text-xs opacity-60">{r.info}</p>
                  {st && <p className={`text-xs ${st.kind === "done" ? "text-green-700" : st.kind === "error" ? "text-red-600" : "text-amber-700"}`}>{st.text}</p>}
                </div>
                <button type="button" className="text-sm underline" onClick={() => setOpen(open === r.id ? null : r.id)}>
                  {open === r.id ? "Chiudi" : r.image ? "Cambia foto" : "Scegli foto"}
                </button>
                {r.image && (
                  <button
                    type="button"
                    className="text-sm text-red-600"
                    onClick={async () => {
                      await clearImages(r.id);
                      router.refresh();
                    }}
                  >
                    Togli foto principale
                  </button>
                )}
              </div>
              {isOpen && (
                <OfficialPicker
                  query={`listingId=${encodeURIComponent(r.id)}`}
                  onChoose={async (c) => {
                    const res = await applyOfficialImage(r.id, c.productId, Boolean(r.image));
                    if (!res.ok) return res.error ?? "Errore";
                    setStatus((s) => ({ ...s, [r.id]: { kind: "done", text: `Foto messa: ${c.name}` } }));
                    setOpen(null);
                    router.refresh();
                    return null;
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
