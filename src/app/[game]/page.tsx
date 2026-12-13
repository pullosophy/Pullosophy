import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Condition, ListingKind, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ListingCard } from "@/components/listing-card";
import { setName } from "@/lib/set-name";
import { FilterForm } from "@/components/filter-form";
import { conditionLabels } from "@/lib/labels";
import { getT } from "@/lib/i18n";
import { SetTiles } from "@/components/set-tiles";
import { compareCardNumbers } from "@/lib/card-number";

export const dynamic = "force-dynamic";

const kinds: Record<string, { kind: ListingKind; label: "singles" | "sealed" | "graded" }> = {
  single: { kind: "SINGLE", label: "singles" },
  sealed: { kind: "SEALED", label: "sealed" },
  graded: { kind: "GRADED", label: "graded" },
};

// "numero" (ordine del raccoglitore) si applica dopo la query, perche' i numeri delle carte sono testo ("4/102", "TG01").
const sorts: Record<"numero" | "recenti" | "prezzo-asc" | "prezzo-desc", Prisma.ListingOrderByWithRelationInput> = {
  numero: { createdAt: "desc" },
  recenti: { createdAt: "desc" },
  "prezzo-asc": { priceCents: "asc" },
  "prezzo-desc": { priceCents: "desc" },
};
type SortKey = keyof typeof sorts;

type Search = {
  tipo?: string;
  set?: string;
  lingua?: string;
  cond?: string;
  min?: string;
  max?: string;
  ordina?: string;
  q?: string;
  vista?: string;
};

const euroToCents = (v?: string) => {
  const n = Number(v?.replace(",", "."));
  return v && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : undefined;
};

export async function generateMetadata({ params, searchParams }: { params: Promise<{ game: string }>; searchParams: Promise<Search> }): Promise<Metadata> {
  const [{ game: slug }, { tipo, set }, { locale, t }] = await Promise.all([params, searchParams, getT()]);
  const game = await db.game.findUnique({ where: { slug } });
  if (!game) return {};
  const cardSet = set ? await db.cardSet.findUnique({ where: { gameId_slug: { gameId: game.id, slug: set } } }) : null;
  const base = tipo && kinds[tipo] ? `${t.nav[kinds[tipo].label]} ${game.name}` : `${t.catalog.cards} ${game.name}`;
  const label = cardSet ? `${setName(cardSet, locale)} · ${base}` : base;
  return {
    title: label,
    description: `${label}: ${t.catalog.metaDescription}`,
  };
}

export default async function GamePage({ params, searchParams }: { params: Promise<{ game: string }>; searchParams: Promise<Search> }) {
  const [{ game: slug }, sp, { locale, t }] = await Promise.all([params, searchParams, getT()]);
  const { tipo, set, lingua, cond, q } = sp;
  // Dentro un'espansione l'ordine naturale e' quello del numero di carta; altrove i piu' recenti.
  const ordina: SortKey =
    sp.ordina && sp.ordina in sorts && (set || sp.ordina !== "numero") ? (sp.ordina as SortKey) : set ? "numero" : "recenti";
  const min = euroToCents(sp.min);
  const max = euroToCents(sp.max);
  // "Singole" senza filtri: prima si sceglie l'espansione (niente carte di set diversi tutte mescolate).
  const setIndex = tipo === "single" && !set && !q && !lingua && !cond && !sp.min && !sp.max && sp.vista !== "tutte";

  const game = await db.game.findUnique({ where: { slug } });
  if (!game || !game.active) notFound();

  const base: Prisma.ListingWhereInput = { gameId: game.id, published: true, stock: { gt: 0 } };
  const where: Prisma.ListingWhereInput = {
    ...base,
    kind: tipo ? kinds[tipo]?.kind : undefined,
    set: set ? { slug: set } : undefined,
    language: lingua || undefined,
    condition: cond && cond in conditionLabels ? (cond as Condition) : undefined,
    priceCents: min !== undefined || max !== undefined ? { gte: min, lte: max } : undefined,
    OR: q
      ? [
          { title: { contains: q, mode: "insensitive" } },
          { card: { name: { contains: q, mode: "insensitive" } } },
          { set: { name: { contains: q, mode: "insensitive" } } },
          { set: { nameIt: { contains: q, mode: "insensitive" } } },
        ]
      : undefined,
  };

  const [found, total, sets, languages, soldOut, singleSets] = await Promise.all([
    setIndex
      ? Promise.resolve([] as never[])
      : db.listing.findMany({ where, include: { card: true, set: true, game: true }, orderBy: sorts[ordina], take: set ? 1000 : 60 }),
    db.listing.count({ where }),
    // Solo le espansioni e le lingue che hanno prodotti in vendita.
    db.cardSet.findMany({
      where: { listings: { some: base } },
      select: { slug: true, name: true, nameIt: true },
      orderBy: { releaseDate: "desc" },
    }),
    db.listing.findMany({ where: base, distinct: ["language"], select: { language: true } }),
    // Esauriti di recente: restano visibili (chi li cerca puo' chiedere l'avviso di ritorno) ma in fondo, senza filtri.
    db.listing.findMany({
      where: setIndex ? { id: "" } : { ...where, stock: 0, releaseDate: null },
      include: { card: true, set: true, game: true },
      orderBy: { updatedAt: "desc" },
      take: 8,
    }),
    // Indice delle singole: espansioni con almeno una singola disponibile e quante ne hanno.
    setIndex
      ? db.cardSet.findMany({
          where: { gameId: game.id, listings: { some: { ...base, kind: "SINGLE" } } },
          select: {
            slug: true,
            name: true,
            nameIt: true,
            series: true,
            logoUrl: true,
            releaseDate: true,
            game: { select: { slug: true } },
            _count: { select: { listings: { where: { ...base, kind: "SINGLE" } } } },
          },
          orderBy: [{ releaseDate: "desc" }, { name: "asc" }],
        })
      : Promise.resolve([]),
  ]);
  // Ordine del raccoglitore: prima i prodotti senza numero (sigillati), poi le carte per numero, a parita' il prezzo piu' alto.
  const listings =
    ordina === "numero"
      ? [...found].sort(
          (a, b) =>
            Number(!!a.card) - Number(!!b.card) ||
            compareCardNumbers(a.card?.number, b.card?.number) ||
            b.priceCents - a.priceCents,
        )
      : found;
  // Espansioni raggruppate per serie (es. "Scarlatto e Violetto"), la serie piu' recente in alto.
  const seriesGroups: { name: string | null; sets: (typeof singleSets)[number][] }[] = [];
  for (const s of singleSets) {
    const g = seriesGroups.find((x) => x.name === (s.series ?? null));
    if (g) g.sets.push(s);
    else seriesGroups.push({ name: s.series ?? null, sets: [s] });
  }
  seriesGroups.sort((a, b) => Number(a.name === null) - Number(b.name === null));
  const currentSet = set ? sets.find((s) => s.slug === set) : undefined;

  const query = (patch: Partial<Search>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) p.set(k, v);
    const s = p.toString();
    return `/${game.slug}${s ? `?${s}` : ""}`;
  };

  const chips: { label: string; href: string }[] = [
    set && { label: setName(sets.find((s) => s.slug === set), locale) || set, href: query({ set: undefined }) },
    lingua && { label: t.languages[lingua as keyof typeof t.languages] ?? lingua, href: query({ lingua: undefined }) },
    cond && { label: conditionLabels[cond as Condition] ?? cond, href: query({ cond: undefined }) },
    sp.min && { label: `${t.catalog.from} ${sp.min} €`, href: query({ min: undefined }) },
    sp.max && { label: `${t.catalog.upTo} ${sp.max} €`, href: query({ max: undefined }) },
    q && { label: `“${q}”`, href: query({ q: undefined }) },
    tipo === "single" && sp.vista === "tutte" && !set && { label: t.catalog.allSingles.replace(" →", ""), href: query({ vista: undefined }) },
  ].filter((c): c is { label: string; href: string } => !!c);

  const pill = (active: boolean) =>
    `rounded-full px-4 py-1.5 text-sm font-medium border ${
      active ? "bg-foreground text-white border-foreground" : "border-line hover:border-foreground"
    }`;
  const field = "w-full rounded-full border border-line bg-white px-3 py-2 text-sm";

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-brand">{t.catalog.kicker}</p>
        <h1 className="font-display text-6xl">
          {game.name}
          {tipo && kinds[tipo] && <span className="text-black/30"> · {t.nav[kinds[tipo].label]}</span>}
        </h1>
        {currentSet && (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 pt-1">
            <h2 className="font-display text-3xl text-brand">{setName(currentSet, locale)}</h2>
            {tipo === "single" && (
              <Link href={query({ set: undefined, ordina: undefined })} className="text-sm font-semibold hover:text-brand">
                {t.catalog.backToSets}
              </Link>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link href={query({ tipo: undefined, cond: undefined })} className={pill(!tipo)}>{t.catalog.all}</Link>
        {Object.entries(kinds).map(([key, k]) => (
          <Link key={key} href={query({ tipo: key, cond: key === "single" ? cond : undefined })} className={pill(tipo === key)}>
            {t.nav[k.label]}
          </Link>
        ))}
      </div>

      <FilterForm
        action={`/${game.slug}`}
        labels={{ open: t.catalog.filters, close: t.catalog.hideFilters, apply: t.catalog.apply }}
        defaultOpen={chips.length > 0}
        search={
          <>
            {tipo && <input type="hidden" name="tipo" value={tipo} />}
            <input
              name="q"
              defaultValue={q}
              placeholder={t.catalog.search}
              className="w-full rounded-full border border-line bg-muted px-4 py-2.5 text-sm outline-none focus:border-foreground"
            />
          </>
        }
        filters={
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            <select name="set" defaultValue={set ?? ""} className={`${field} col-span-2`}>
              <option value="">{t.catalog.allSets}</option>
              {sets.map((s) => (
                <option key={s.slug} value={s.slug}>{setName(s, locale)}</option>
              ))}
            </select>
            <select name="lingua" defaultValue={lingua ?? ""} className={field}>
              <option value="">{t.catalog.allLanguages}</option>
              {languages.map(({ language }) => (
                <option key={language} value={language}>{t.languages[language as keyof typeof t.languages] ?? language}</option>
              ))}
            </select>
            {(!tipo || tipo === "single") && (
              <select name="cond" defaultValue={cond ?? ""} className={field}>
                <option value="">{t.catalog.anyCondition}</option>
                {Object.entries(conditionLabels).map(([v, label]) => (
                  <option key={v} value={v}>{label}</option>
                ))}
              </select>
            )}
            <div className="flex gap-2">
              <input name="min" inputMode="decimal" defaultValue={sp.min} placeholder={t.catalog.min} className={field} />
              <input name="max" inputMode="decimal" defaultValue={sp.max} placeholder={t.catalog.max} className={field} />
            </div>
            <select name="ordina" defaultValue={ordina} className={field}>
              {(Object.keys(sorts) as SortKey[]).filter((k) => set || k !== "numero").map((k) => (
                <option key={k} value={k}>{t.catalog.sorts[k]}</option>
              ))}
            </select>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-black/50">{total} {total === 1 ? t.catalog.product : t.catalog.products}</span>
        {chips.map((c) => (
          <Link key={c.label} href={c.href} className="rounded-full bg-muted px-3 py-1 hover:bg-line">
            {c.label} ✕
          </Link>
        ))}
        {chips.length > 1 && (
          <Link href={query({ set: undefined, lingua: undefined, cond: undefined, min: undefined, max: undefined, q: undefined })} className="font-semibold hover:text-brand">
            {t.catalog.reset}
          </Link>
        )}
      </div>

      {setIndex ? (
        singleSets.length === 0 ? (
          <p className="rounded-2xl bg-muted p-10 text-center text-black/60">{t.catalog.noSingles}</p>
        ) : (
          <div className="space-y-10">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="font-display text-5xl">{t.catalog.bySetTitle}</h2>
                <p className="text-black/60">{t.catalog.bySetText}</p>
              </div>
              <Link href={query({ vista: "tutte" })} className="text-sm font-semibold hover:text-brand">
                {t.catalog.allSingles}
              </Link>
            </div>
            {seriesGroups.map((g) => (
              <SetTiles
                key={g.name ?? "-"}
                sets={g.sets}
                locale={locale}
                productsLabel={t.catalog.products}
                tipo="single"
                showAll
                header={
                  seriesGroups.length > 1 && (
                    <h3 className="border-b border-line pb-2 font-display text-3xl">{g.name ?? t.catalog.otherSets}</h3>
                  )
                }
              />
            ))}
          </div>
        )
      ) : listings.length === 0 ? (
        <p className="rounded-2xl bg-muted p-10 text-center text-black/60">{t.catalog.empty}</p>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
          {listings.map((l) => (
            <ListingCard key={l.id} listing={l} t={t} locale={locale} />
          ))}
        </div>
      )}
      {soldOut.length > 0 && (
        <section className="space-y-3 border-t border-line pt-8">
          <h2 className="font-display text-3xl">{t.catalog.soldOutTitle}</h2>
          <p className="text-sm text-black/60">{t.catalog.soldOutText}</p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {soldOut.map((l) => (
              <ListingCard key={l.id} listing={l} t={t} locale={locale} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
