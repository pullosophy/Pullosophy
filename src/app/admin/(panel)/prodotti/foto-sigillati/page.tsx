import Link from "next/link";
import { db } from "@/lib/db";
import { languageLabels } from "@/lib/labels";
import { PhotoRows } from "./rows";

// Foto ufficiali per i prodotti sigillati: in automatico quando la scelta è sicura, altrimenti un tocco sulla foto giusta.
export default async function SealedPhotosPage({ searchParams }: { searchParams: Promise<{ tutti?: string }> }) {
  const { tutti } = await searchParams;
  const listings = await db.listing.findMany({
    where: { kind: "SEALED", ...(tutti ? {} : { images: { isEmpty: true } }) },
    select: { id: true, title: true, language: true, images: true, published: true, set: { select: { name: true, logoUrl: true } } },
    orderBy: [{ updatedAt: "desc" }],
  });
  const rows = listings.map((l) => ({
    id: l.id,
    title: l.title,
    info: [l.set?.name, languageLabels[l.language] ?? l.language.toUpperCase(), l.published ? "Online" : "Bozza"].filter(Boolean).join(" · "),
    image: l.images[0] ?? null,
  }));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-bold">Foto dei sigillati</h1>
        <Link href={tutti ? "/admin/prodotti/foto-sigillati" : "/admin/prodotti/foto-sigillati?tutti=1"} className="text-sm underline">
          {tutti ? "Solo quelli senza foto" : "Mostra anche quelli con la foto"}
        </Link>
      </div>
      <p className="text-sm opacity-70">
        Foto ufficiali dei prodotti (confezione internazionale/inglese, sfondo bianco, alta qualità). Premi il pulsante rosso per
        metterle in automatico dove la scelta è sicura; per gli altri tocca la foto giusta. Le foto vengono salvate sul tuo sito, e
        restano modificabili dalla scheda del prodotto.
      </p>
      {rows.length === 0 ? (
        <p className="rounded bg-green-600/15 px-3 py-2 text-sm">Tutti i sigillati hanno una foto. 🎉</p>
      ) : (
        <PhotoRows rows={rows} />
      )}
    </div>
  );
}
