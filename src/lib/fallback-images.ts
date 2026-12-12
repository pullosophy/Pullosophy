// Immagini di riserva per le carte che TCGdex non ha ancora (succede per le espansioni appena uscite,
// es. "30th Classic Collection"). Le prendiamo dai dati pubblici di pokemontcg.io su GitHub
// (github.com/PokemonTCG/pokemon-tcg-data): elenco espansioni + carte con i link alle immagini.
const DATA = "https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master";

type PtcgSet = { id: string; name: string; total: number; releaseDate: string };
type PtcgCard = { id: string; number: string; name: string; images?: { small?: string; large?: string } };
export type FallbackImage = { small: string; large: string };

async function json<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

// "Genesect-EX" = "Genesect EX", "Palkia LV.X" = "Palkia", "Erika's Jigglypuff" = "Erikas Jigglypuff"
export const cardKey = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\blv\.?\s*x\b/g, "")
    .replace(/[^a-z0-9]/g, "");
const numKey = (n: string) => n.replace(/^0+(?=.)/, "").toLowerCase();
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));

// Trova l'espansione corrispondente: stessa data di uscita e stesso numero di carte, poi il nome piu' simile.
export function pickSet(sets: PtcgSet[], target: { name: string; releaseDate?: string | null; total?: number | null }) {
  const day = target.releaseDate?.slice(0, 10).replace(/-/g, "/");
  const tw = words(target.name);
  const score = (s: PtcgSet) => {
    const sw = words(s.name);
    const common = [...tw].filter((w) => sw.has(w)).length;
    return common / new Set([...tw, ...sw]).size;
  };
  const candidates = sets.filter(
    (s) => (!day || s.releaseDate === day) && (!target.total || s.total === target.total) && score(s) > 0,
  );
  return candidates.sort((a, b) => score(b) - score(a))[0] ?? null;
}

// Abbina le carte: prima stesso nome e stesso numero, poi stesso nome nell'ordine dell'elenco
// (la Classic Collection su TCGdex e' numerata 001-030, su pokemontcg.io con i numeri originali).
export function matchCards(ours: { localId: string; name: string }[], theirs: PtcgCard[]) {
  const out = new Map<string, FallbackImage>();
  const used = new Set<string>();
  const img = (c: PtcgCard) => (c.images?.large || c.images?.small ? { small: c.images.small ?? c.images.large!, large: c.images.large ?? c.images.small! } : null);
  const pending: { localId: string; name: string }[] = [];
  for (const o of ours) {
    const hit = theirs.find((t) => !used.has(t.id) && numKey(t.number) === numKey(o.localId) && cardKey(t.name) === cardKey(o.name));
    if (hit && img(hit)) {
      used.add(hit.id);
      out.set(o.localId, img(hit)!);
    } else pending.push(o);
  }
  for (const o of pending) {
    const hit = theirs.find((t) => !used.has(t.id) && cardKey(t.name) === cardKey(o.name) && img(t));
    if (hit) {
      used.add(hit.id);
      out.set(o.localId, img(hit)!);
    }
  }
  return out;
}

// Mappa numero carta (TCGdex) -> immagine. Vuota se l'espansione non si trova: in quel caso nessun danno.
export async function fallbackImages(
  target: { name: string; releaseDate?: string | null; total?: number | null },
  cards: { localId: string; name: string }[],
) {
  const sets = await json<PtcgSet[]>(`${DATA}/sets/en.json`);
  if (!sets) return new Map<string, FallbackImage>();
  const set = pickSet(sets, target) ?? pickSet(sets, { ...target, total: null });
  if (!set) return new Map<string, FallbackImage>();
  const theirs = await json<PtcgCard[]>(`${DATA}/cards/en/${encodeURIComponent(set.id)}.json`);
  return theirs ? matchCards(cards, theirs) : new Map<string, FallbackImage>();
}
