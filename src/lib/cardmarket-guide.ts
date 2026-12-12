// Listino prezzi pubblico di Cardmarket per i Pokémon (lo stesso che usa TCGdex), aggiornato da Cardmarket
// ogni giorno. Lo usiamo quando TCGdex non ha il prezzo di una carta (es. espansioni nuove).
const URL = "https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_6.json";

export type CmPrice = {
  updated?: string;
  avg?: number;
  low?: number;
  trend?: number;
  "avg-holo"?: number;
  "low-holo"?: number;
  "trend-holo"?: number;
};

type Guide = { createdAt?: string; priceGuides?: ({ idProduct: number } & CmPrice)[] };

let cache: { at: number; byId: Map<number, CmPrice> } | null = null;
let loading: Promise<Map<number, CmPrice> | null> | null = null;

async function load() {
  if (cache && Date.now() - cache.at < 60 * 60 * 1000) return cache.byId;
  loading ??= (async () => {
    try {
      const res = await fetch(URL, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return null;
      const data = (await res.json()) as Guide;
      const byId = new Map<number, CmPrice>();
      for (const p of data.priceGuides ?? []) byId.set(p.idProduct, { ...p, updated: data.createdAt });
      cache = { at: Date.now(), byId };
      return byId;
    } catch {
      return null;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

export async function cardmarketGuidePrice(idProduct: number): Promise<CmPrice | null> {
  return (await load())?.get(idProduct) ?? null;
}
