// Foto ufficiali dei prodotti sigillati.
// Fonte: tcgcsv.com, copia pubblica e gratuita (aggiornata ogni giorno) del catalogo TCGplayer, che per ogni
// espansione elenca anche i sigillati (buste, box, ETB, tin...) con la foto del prodotto in alta qualità
// (1000 px, sfondo bianco). Le confezioni sono quelle in inglese/internazionali.
// Qui: trovare l'espansione giusta, poi i prodotti che somigliano al titolo del nostro sigillato.

const BASE = "https://tcgcsv.com/tcgplayer";
const UA = { "User-Agent": "Mozilla/5.0 (compatible; shop-image-lookup/1.0)" };

// Categorie TCGplayer per gioco (slug del nostro Game).
const CATEGORY: Record<string, number> = { pokemon: 3, "one-piece": 68 };

export type Group = { groupId: number; name: string; publishedOn: string };
type Product = { productId: number; name: string; imageUrl: string; extendedData: { name: string }[] };

export type Candidate = { productId: number; name: string; thumb: string; image: string; score: number; group: string };

export const imageUrl = (productId: number, size: "thumb" | "large") =>
  `https://tcgplayer-cdn.tcgplayer.com/product/${productId}_${size === "thumb" ? "200w" : "in_1000x1000"}.jpg`;

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { headers: UA, next: { revalidate: 86400 } });
  if (!r.ok) throw new Error(`Catalogo foto non raggiungibile (${r.status})`);
  return (await r.json()) as T;
}

export async function groups(gameSlug: string): Promise<Group[]> {
  const cat = CATEGORY[gameSlug];
  if (!cat) return [];
  const data = await getJson<{ results: Group[] }>(`${BASE}/${cat}/groups`);
  return data.results;
}

async function products(gameSlug: string, groupId: number): Promise<Product[]> {
  const data = await getJson<{ results: Product[] }>(`${BASE}/${CATEGORY[gameSlug]}/${groupId}/products`);
  return data.results;
}

export function norm(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// "SV05: Temporal Forces" → "temporal forces"; "SM - Cosmic Eclipse" → "cosmic eclipse";
// "SV01: Scarlet & Violet Base Set" → "scarlet and violet".
export function groupKey(name: string) {
  return norm(name.replace(/^[A-Z]{1,5}\d*[a-z]?\s*(:| - )\s*/, "")).replace(/ base set$/, "");
}

const NOT_PRODUCTS = /promo|mcdonald|prize pack|energies|trainer gallery|galarian gallery|shiny vault|radiant collection|classic collection|jumbo/i;

// Espansioni TCGplayer corrispondenti alla nostra (di solito una).
export function matchGroups(all: Group[], set: { name: string; releaseDate: Date | null }): Group[] {
  const key = groupKey(set.name);
  const day = 86400000;
  const near = (g: Group) => !set.releaseDate || Math.abs(new Date(g.publishedOn).getTime() - set.releaseDate.getTime()) < 45 * day;
  const exact = all.filter((g) => groupKey(g.name) === key);
  // Sottoinsiemi (es. "30th Celebration Classic Collection") non hanno sigillati propri: aggiungiamo l'espansione madre.
  const parents = all.filter((g) => key.startsWith(`${groupKey(g.name)} `) && groupKey(g.name).length > 3 && near(g));
  if (exact.length) return [...exact, ...parents].slice(0, 2);
  const contains = all.filter((g) => key.length > 2 && (groupKey(g.name).includes(key) || key.includes(groupKey(g.name))) && near(g) && !NOT_PRODUCTS.test(g.name));
  if (contains.length) return contains.slice(0, 2);
  // Ultima spiaggia: stessa data di uscita (±5 giorni), escluse promo e simili.
  if (!set.releaseDate) return [];
  return all.filter((g) => Math.abs(new Date(g.publishedOn).getTime() - set.releaseDate!.getTime()) < 5 * day && !NOT_PRODUCTS.test(g.name)).slice(0, 2);
}

export function isSealedProduct(p: Pick<Product, "name" | "extendedData">) {
  if (p.extendedData.some((e) => e.name === "Number" || e.name === "Rarity")) return false; // è una carta
  // Esclusi: codici online, casse da distributore, lotti "Set of 2", bundle di catene USA.
  return !/^code card|digital|\bcase\b|\(\d+ ?ct\)|costco|sam'?s club|walmart|target exclusive|dollar general|set of (\d|two|three)|art bundle|pack bundle|tins? \d-pack|bulk/i.test(p.name);
}

// Parole del nostro titolo (italiano) → cosa cercare nel nome inglese.
type Rule = { want: RegExp; avoid?: RegExp };
function rulesFor(title: string, sealedType: string | null): Rule[] {
  const t = norm(title);
  const r: Rule[] = [];
  if (/display|box 24|24 blister|36 bust/.test(t) && /blister/.test(t)) r.push({ want: /blister.*display|display.*blister/i });
  else if (/mini ?tin/.test(t) && /display|espositore/.test(t)) r.push({ want: /mini tin display/i });
  else if (/mini ?tin/.test(t)) r.push({ want: /mini tin/i, avoid: /display|pack/i });
  else if (/\btin\b/.test(t)) r.push({ want: /\btin\b/i, avoid: /mini|display|set of/i });
  else if (/elite|etb|allenatore/.test(t) || sealedType === "ELITE_TRAINER_BOX") r.push({ want: /elite trainer box/i, avoid: /pokemon center|display/i });
  else if (/build|battle box|b ?and ?b/.test(t) || sealedType === "BUILD_BATTLE") r.push({ want: /build (and|&) battle box/i, avoid: /display|stadium/i });
  else if (/bundle/.test(t) || sealedType === "BUNDLE") r.push({ want: /booster bundle/i, avoid: /display|art bundle/i });
  else if (/blister/.test(t) || sealedType === "BLISTER") {
    if (/\b3\b|tre|three|triplo/.test(t)) r.push({ want: /3 pack blister|3-pack blister|three booster/i });
    else if (/premium|checklane/.test(t)) r.push({ want: /checklane/i });
    else if (/\b2\b|due/.test(t)) r.push({ want: /2[- ]pack blister/i });
    else r.push({ want: /single pack blister|1 pack blister|checklane/i });
  } else if (/booster box|box 36|display|36 buste|box di buste/.test(t) || sealedType === "BOOSTER_BOX")
    r.push({ want: /booster box|booster display/i, avoid: /half|enhanced|build|elite|ex box/i });
  else if (/busta|bustina|booster|pack/.test(t) || sealedType === "BOOSTER_PACK") r.push({ want: /booster pack$|^[^[]*booster pack\b/i, avoid: /sleeved|art bundle|blister|fun pack/i });
  else if (/collezione|collection|premium|box/.test(t) || sealedType === "COLLECTION_BOX") r.push({ want: /collection|ex box/i, avoid: /booster|elite trainer|build|blister|\btin\b/i });
  else if (/mazzo|deck/.test(t)) r.push({ want: /deck/i, avoid: /display/i });
  return r;
}

// Parole italiane comuni nei titoli: non aiutano a distinguere i prodotti inglesi.
const STOP = new Set(
  "busta buste bustina booster box elite trainer allenatore allenatori collezione speciale premium mini tin blister da di del della e and the pack set 1 2 3 24 36 il la lo gcc pokemon gioco carte espansione display".split(" "),
);

export function scoreProduct(name: string, title: string, sealedType: string | null, setName: string): number {
  const rules = rulesFor(title, sealedType);
  let score = 0;
  for (const rule of rules) {
    if (rule.want.test(name)) score += 10;
    if (rule.avoid?.test(name)) score -= 6;
  }
  if (/pokemon center/i.test(name)) score -= 2; // versioni esclusive USA: meglio quelle da negozio
  // Parole "speciali" del titolo (es. nomi dei Pokémon: Mew, Pikachu, Greninja) presenti nel nome inglese.
  const setWords = new Set(norm(setName).split(" "));
  const n = ` ${norm(name)} `;
  for (const w of norm(title).split(" ")) {
    if (w.length < 3 || STOP.has(w) || setWords.has(w)) continue;
    if (n.includes(` ${w} `)) score += 4;
  }
  return score;
}

export async function findCandidates(input: {
  gameSlug: string;
  setName: string;
  releaseDate: Date | null;
  title: string;
  sealedType: string | null;
  groupId?: number; // espansione scelta a mano
}): Promise<{ groups: Group[]; candidates: Candidate[] }> {
  const all = await groups(input.gameSlug);
  const picked = input.groupId ? all.filter((g) => g.groupId === input.groupId) : matchGroups(all, { name: input.setName, releaseDate: input.releaseDate });
  const lists = await Promise.all(picked.map(async (g) => ({ g, items: await products(input.gameSlug, g.groupId) })));
  const candidates = lists
    .flatMap(({ g, items }) =>
      items.filter(isSealedProduct).map((p) => ({
        productId: p.productId,
        name: p.name,
        thumb: imageUrl(p.productId, "thumb"),
        image: imageUrl(p.productId, "large"),
        score: scoreProduct(p.name, input.title, input.sealedType, input.setName),
        group: g.name,
      })),
    )
    .sort((a, b) => b.score - a.score || a.name.length - b.name.length);
  return { groups: picked, candidates };
}

// La scelta è "sicura" se il primo è chiaramente meglio del secondo (es. una sola Busta, un solo ETB).
export function confidentPick(c: Candidate[]): Candidate | null {
  if (!c.length || c[0].score < 10) return null;
  if (c.length > 1 && c[1].score >= c[0].score - 1) return null;
  return c[0];
}

// Scarica la foto grande e la salva su Vercel Blob (così non dipende da siti esterni).
export async function storeOfficialImage(productId: number): Promise<string> {
  const src = imageUrl(productId, "large");
  const r = await fetch(src, { headers: UA, cache: "no-store" });
  const type = r.headers.get("content-type") ?? "";
  if (!r.ok || !type.startsWith("image/")) throw new Error("Foto non disponibile");
  const bytes = await r.arrayBuffer();
  if (bytes.byteLength < 15_000) throw new Error("Foto troppo piccola, la scartiamo");
  if (!process.env.BLOB_READ_WRITE_TOKEN) return src;
  const { put } = await import("@vercel/blob");
  const blob = await put(`listings/ufficiale-${productId}.jpg`, Buffer.from(bytes), {
    access: "public",
    addRandomSuffix: true,
    contentType: type,
  });
  return blob.url;
}

// ---- Catalogo ufficiale dei sigillati di un'espansione (per il Carico rapido) ----

export type OfficialSealed = { productId: number; name: string; thumb: string; title: string; sealedType: string };

// Tipo di sigillato dal nome inglese.
export function sealedTypeOf(name: string): string {
  const n = name.toLowerCase();
  if (/elite trainer box/.test(n)) return "ELITE_TRAINER_BOX";
  if (/build (&|and) battle/.test(n)) return "BUILD_BATTLE";
  if (/booster bundle/.test(n)) return "BUNDLE";
  if (/blister/.test(n)) return "BLISTER";
  if (/\btins?\b/.test(n)) return "TIN";
  if (/booster box|booster display/.test(n)) return "BOOSTER_BOX";
  if (/booster pack|\bpack$/.test(n)) return "BOOSTER_PACK";
  if (/collection|ex box|premium/.test(n)) return "COLLECTION_BOX";
  return "OTHER";
}

// Titolo italiano proposto: "30th Celebration Ditto Premium Collection" → "Collezione Premium Ditto Celebrazione 30°".
export function italianTitle(name: string, setName: string, setNameIt: string | null): string {
  let rest = name.replace(/^pok[eé]mon /i, "").replace(/\((international|retail) version\)/i, "").trim();
  const setRe = new RegExp(`^${setName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:?\\s*`, "i");
  rest = rest.replace(setRe, "").replace(/\[([^\]]+)\]?/g, "$1").replace(/\s[-:]\s|:\s/g, " ").replace(/\s+/g, " ").trim();
  const rules: Array<[RegExp, string]> = [
    [/^Classic Collection Pack$/i, "Busta Classic Collection"],
    [/^(.*?)\s*ex Box\s*(.*)$/i, "Collezione $1 ex $2"],
    [/^(.*?)\s*Ultra-Premium Collection\s*(.*)$/i, "Collezione Ultra Premium $1 $2"],
    [/^(.*?)\s*Super-Premium Collection\s*(.*)$/i, "Collezione Super Premium $1 $2"],
    [/^(.*?)\s*Premium Figure Collection\s*(.*)$/i, "Collezione Premium con Statuina $1 $2"],
    [/^(.*?)\s*Premium Poster Collection\s*(.*)$/i, "Collezione Premium Poster $1 $2"],
    [/^(.*?)\s*Premium Collection\s*(.*)$/i, "Collezione Premium $1 $2"],
    [/^(.*?)\s*Figure Collection\s*(.*)$/i, "Collezione con Statuina $1 $2"],
    [/^(.*?)\s*Poster Collection\s*(.*)$/i, "Collezione Poster $1 $2"],
    [/^(.*?)\s*Binder Collection\s*(.*)$/i, "Collezione con Raccoglitore $1 $2"],
    [/^(.*?)\s*Tech Sticker Collection\s*(.*)$/i, "Collezione Adesivi $1 $2"],
    [/^(.*?)\s*Pin Collection\s*(.*)$/i, "Collezione Spille $1 $2"],
    [/^(.*?)\s*Special Collection\s*(.*)$/i, "Collezione Speciale $1 $2"],
    [/^(.*?)\s*Collection\s*(.*)$/i, "Collezione $1 $2"],
    [/^(.*?)\s*Mini Tin Display\s*(.*)$/i, "Espositore Mini Tin $1 $2"],
    [/^(.*?)\s*Mini Tin\s*(.*)$/i, "Mini Tin $1 $2"],
    [/^(.*?)\s*ex Tin\s*(.*)$/i, "Tin $1 $2"],
    [/^(.*?)\s*Battle Deck\s*(.*)$/i, "Mazzo Lotte $1 $2"],
    [/^(.*?)\s*Sleeved Booster Pack\s*(.*)$/i, "Busta $1 $2"],
    [/^(.*?)\s*Booster Pack\s*(.*)$/i, "Busta $1 $2"],
    [/^(.*?)\s*2-Pack Blister\s*(.*)$/i, "Blister 2 buste $1 $2"],
    [/^(.*?)\s*3[- ]Pack Blisters?\s*(.*)$/i, "Blister 3 buste $1 $2"],
    [/^(.*?)\s*Single Pack Blister\s*(.*)$/i, "Blister 1 busta $1 $2"],
    [/^(.*?)\s*Premium Checklane Blister\s*(.*)$/i, "Blister Premium $1 $2"],
  ];
  for (const [re, to] of rules) {
    if (re.test(rest)) {
      rest = rest.replace(re, to);
      break;
    }
  }
  return `${rest.replace(/\s+/g, " ").trim()} ${setNameIt ?? setName}`.replace(/\s+/g, " ").trim();
}

// Tutti i sigillati ufficiali dell'espansione (escluse le esclusive Pokémon Center USA, casse e codici online).
export async function officialSealedForSet(set: { gameSlug: string; name: string; nameIt: string | null; releaseDate: Date | null }): Promise<OfficialSealed[]> {
  const all = await groups(set.gameSlug);
  const picked = matchGroups(all, { name: set.name, releaseDate: set.releaseDate });
  const lists = await Promise.all(picked.map((g) => products(set.gameSlug, g.groupId)));
  const seen = new Set<number>();
  return lists
    .flat()
    .filter((p) => isSealedProduct(p) && !/pokemon center|fun pack/i.test(p.name) && !seen.has(p.productId) && seen.add(p.productId))
    .map((p) => ({
      productId: p.productId,
      name: p.name,
      thumb: imageUrl(p.productId, "thumb"),
      title: italianTitle(p.name, set.name, set.nameIt),
      sealedType: sealedTypeOf(p.name),
    }));
}
