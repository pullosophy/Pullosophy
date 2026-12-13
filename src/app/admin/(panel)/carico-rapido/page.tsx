import Link from "next/link";
import { db } from "@/lib/db";
import { sealedTemplates } from "@/lib/sealed-catalog";
import {
  officialSealedForSet,
  type OfficialSealed,
} from "@/lib/official-images";
import { QuickSingles } from "./quick-singles";
import { QuickSealed } from "./quick-sealed";

export const maxDuration = 60;

type Params = Promise<{ set?: string; tipo?: string; q?: string }>;

// "Carico rapido": una griglia per mettere in vendita molte carte (o sigillati) di un'espansione in un colpo solo.
export default async function QuickLoadPage({
  searchParams,
}: {
  searchParams: Promise<{ set?: string; tipo?: string; q?: string }>;
}) {
  const {
    set: setId,
    tipo = "singole",
    q = "",
  } = await (searchParams as Params);
  const sets = await db.cardSet.findMany({
    where: { game: { slug: "pokemon" } },
    select: {
      id: true,
      name: true,
      nameIt: true,
      releaseDate: true,
      series: true,
      logoUrl: true,
      _count: { select: { cards: true } },
    },
    orderBy: [{ releaseDate: "desc" }, { name: "asc" }],
  });
  const set = setId ? sets.find((s) => s.id === setId) : undefined;

  const cards = set
    ? await db.card.findMany({
        where: {
          setId: set.id,
          ...(q.trim()
            ? {
                OR: [
                  { name: { contains: q.trim(), mode: "insensitive" } },
                  { number: { startsWith: q.trim() } },
                ],
              }
            : {}),
        },
        select: {
          id: true,
          name: true,
          number: true,
          rarity: true,
          imageSmall: true,
          cmTrendCents: true,
          cmLowCents: true,
          cmUrl: true,
          listings: {
            where: { kind: "SINGLE" },
            select: {
              stock: true,
              condition: true,
              language: true,
              priceCents: true,
            },
          },
        },
        orderBy: { number: "asc" },
      })
    : [];

  const sealed = set
    ? await db.listing.findMany({
        where: { setId: set.id, kind: "SEALED", sealedType: { not: null } },
        select: {
          sealedType: true,
          title: true,
          images: true,
          stock: true,
          language: true,
        },
        orderBy: { updatedAt: "desc" },
      })
    : [];
  const templates = set
    ? sealedTemplates(
        set,
        sealed.flatMap((e) =>
          e.sealedType
            ? [{ sealedType: e.sealedType, title: e.title, images: e.images }]
            : [],
        ),
      ).filter((t) => t.key !== "other")
    : [];

  // Prodotti ufficiali dell'espansione (collezioni, tin, mazzi...) con la loro foto.
  let official: OfficialSealed[] = [];
  if (set && tipo === "sigillati") {
    official = await officialSealedForSet({
      gameSlug: "pokemon",
      name: set.name,
      nameIt: set.nameIt,
      releaseDate: set.releaseDate,
    }).catch(() => []);
  }

  // Le carte arrivano ordinate per numero come testo ("10" prima di "2"): riordiniamo per valore numerico.
  const num = (n: string) => parseInt(n.replace(/\D.*$/, ""), 10) || 0;
  cards.sort(
    (a, b) => num(a.number) - num(b.number) || a.number.localeCompare(b.number),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-bold">Carico rapido</h1>
        <Link
          href="/admin/prodotti/nuovo"
          className="text-sm underline underline-offset-4"
        >
          Serve il modulo completo (gradate, foto, descrizione)? Nuovo prodotto
          →
        </Link>
      </div>
      <p className="text-sm opacity-70">
        Scegli un&apos;espansione, scrivi quante copie hai e a che prezzo, poi
        premi “Metti in vendita”. Il prezzo è precompilato con il riferimento
        Cardmarket (modificabile riga per riga o con il ricarico in alto). Se un
        prodotto identico esiste già, le copie si sommano invece di creare un
        doppione.
      </p>

      <form
        className="flex flex-wrap items-end gap-3 rounded-lg border border-black/10 p-4"
        action="/admin/carico-rapido"
      >
        <label className="block text-sm">
          <span className="font-medium">Espansione</span>
          <select
            name="set"
            defaultValue={setId ?? ""}
            className="mt-1 block min-w-64 rounded border border-black/20 px-3 py-2"
          >
            <option value="">— scegli —</option>
            {sets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nameIt ?? s.name}
                {s.releaseDate ? ` (${s.releaseDate.getFullYear()})` : ""}
                {s._count.cards === 0
                  ? " · carte non importate"
                  : ` · ${s._count.cards} carte`}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-medium">Cosa carichi</span>
          <select
            name="tipo"
            defaultValue={tipo}
            className="mt-1 block rounded border border-black/20 px-3 py-2"
          >
            <option value="singole">Carte singole</option>
            <option value="sigillati">Prodotti sigillati</option>
          </select>
        </label>
        {tipo === "singole" && (
          <label className="block text-sm">
            <span className="font-medium">Cerca (nome o numero)</span>
            <input
              name="q"
              defaultValue={q}
              placeholder="es. Pikachu o 25"
              className="mt-1 block rounded border border-black/20 px-3 py-2"
            />
          </label>
        )}
        <button className="rounded bg-foreground px-4 py-2 text-sm font-medium text-background">
          Mostra
        </button>
      </form>

      {set && set._count.cards === 0 && tipo === "singole" && (
        <p className="rounded bg-brand/10 px-3 py-2 text-sm">
          Questa espansione non ha ancora le carte: vai in{" "}
          <Link href="/admin/espansioni" className="underline">
            Espansioni
          </Link>{" "}
          e premi “Aggiorna carte” accanto a “{set.nameIt ?? set.name}”, poi
          torna qui.
        </p>
      )}

      {set && tipo === "singole" && cards.length > 0 && (
        <QuickSingles setName={set.nameIt ?? set.name} cards={cards} />
      )}
      {set && tipo === "sigillati" && (
        <QuickSealed
          setId={set.id}
          setName={set.nameIt ?? set.name}
          templates={templates
            .filter(
              (t) =>
                !official.some(
                  (o) => o.title.toLowerCase() === t.title.toLowerCase(),
                ),
            )
            .map((t) => ({
              key: t.key,
              sealedType: t.sealedType,
              label: t.label,
              title: t.title,
              images: t.images,
            }))}
          official={official.map((o) => ({
            key: `tcg-${o.productId}`,
            sealedType: o.sealedType,
            label: o.name,
            title: o.title,
            images:
              sealed.find(
                (e) =>
                  e.images.length > 0 &&
                  e.title.toLowerCase() === o.title.toLowerCase(),
              )?.images ?? [],
            thumb: o.thumb,
            officialId: o.productId,
          }))}
          existing={sealed.map((e) => ({
            title: e.title,
            stock: e.stock,
            language: e.language,
          }))}
        />
      )}
    </div>
  );
}
