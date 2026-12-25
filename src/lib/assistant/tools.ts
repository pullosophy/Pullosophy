import type Anthropic from "@anthropic-ai/sdk";
import type { ListingKind, Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { findOrder } from "@/app/actions/orders";
import { orderNumber } from "@/lib/email-templates";
import { formatPrice } from "@/lib/format";
import { conditionLabels, languageLabels, sealedLabels } from "@/lib/labels";

// Strumenti che l'assistente puo' usare: leggono solo dal database del negozio, non modificano nulla.
const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://pullosophy.vercel.app").replace(/\/$/, "");

export type ToolContext = { customerId?: string | null };

export function assistantTools(ctx: ToolContext): Anthropic.Beta.BetaToolUnion[] {
  const tools: Anthropic.Beta.BetaToolUnion[] = [
    {
      name: "cerca_prodotti",
      description:
        "Cerca nel catalogo del negozio (carte singole, prodotti sigillati, carte gradate). Restituisce prezzo, disponibilità, condizione, lingua e link alla scheda. Usalo SEMPRE prima di dire se un prodotto c'è o quanto costa. Cerca con poche parole chiave (nome della carta, del Pokémon, dell'espansione o del prodotto), in italiano o inglese: prova anche l'altra lingua se non trovi nulla.",
      input_schema: {
        type: "object",
        properties: {
          testo: { type: "string", description: "Parole chiave, es. \"charizard 151\" o \"elite trainer box\"" },
          tipo: { type: "string", enum: ["singola", "sigillato", "gradata"], description: "Facoltativo: limita a un tipo di prodotto" },
          anche_esauriti: { type: "boolean", description: "true per includere i prodotti esauriti (per proporre l'avviso di ritorno disponibilità)" },
        },
        required: ["testo"],
      },
    },
    {
      name: "info_spedizioni",
      description: "Zone di spedizione con costi e soglie di spedizione gratuita, sempre aggiornati.",
      input_schema: { type: "object", properties: {} },
    },
    {
      name: "stato_ordine",
      description: ctx.customerId
        ? "Stato di un ordine (pagato, spedito, consegnato), numero di tracciamento e articoli. Serve il numero d'ordine di 8 caratteri; l'email serve solo se l'ordine non è del cliente collegato al sito."
        : "Stato di un ordine (pagato, spedito, consegnato), numero di tracciamento e articoli. Servono ENTRAMBI: numero d'ordine di 8 caratteri (nell'email di conferma) ed email usata per l'acquisto. Non provare a indovinarli.",
      input_schema: {
        type: "object",
        properties: {
          numero: { type: "string", description: "Numero d'ordine, es. A1B2C3D4" },
          email: { type: "string", description: "Email usata per l'ordine" },
        },
        required: ["numero"],
      },
    },
  ];
  if (ctx.customerId) {
    tools.push({
      name: "miei_ordini",
      description: "Ultimi ordini del cliente che ha fatto l'accesso al sito, con stato e tracciamento.",
      input_schema: { type: "object", properties: {} },
    });
  }
  return tools;
}

const kindByTipo: Record<string, ListingKind> = { singola: "SINGLE", sigillato: "SEALED", gradata: "GRADED" };

const searchInput = z.object({
  testo: z.string().trim().min(1).max(100),
  tipo: z.enum(["singola", "sigillato", "gradata"]).optional(),
  anche_esauriti: z.boolean().optional(),
});
const orderInput = z.object({ numero: z.string().trim().min(1).max(40), email: z.string().trim().max(200).optional() });

async function searchProducts(raw: unknown) {
  const input = searchInput.parse(raw);
  const words = input.testo.replace(/[^\p{L}\p{N}\s/-]/gu, " ").split(/\s+/).filter((w) => w.length > 1).slice(0, 5);
  const now = new Date();
  const where: Prisma.ListingWhereInput = {
    published: true,
    game: { active: true },
    kind: input.tipo ? kindByTipo[input.tipo] : undefined,
    ...(input.anche_esauriti ? {} : { OR: [{ stock: { gt: 0 } }, { releaseDate: { gt: now } }] }),
    AND: words.map((w) => ({
      OR: [
        { title: { contains: w, mode: "insensitive" as const } },
        { card: { name: { contains: w, mode: "insensitive" as const } } },
        { card: { number: { startsWith: w } } },
        { set: { name: { contains: w, mode: "insensitive" as const } } },
        { set: { nameIt: { contains: w, mode: "insensitive" as const } } },
      ],
    })),
  };
  const [rows, total] = await Promise.all([
    db.listing.findMany({ where, include: { card: true, set: true, game: true }, orderBy: [{ stock: "desc" }, { priceCents: "desc" }], take: 8 }),
    db.listing.count({ where }),
  ]);
  return {
    trovati: total,
    mostrati: rows.length,
    ricerca_completa: `${SITE}/pokemon?q=${encodeURIComponent(input.testo)}`,
    prodotti: rows.map((l) => ({
      titolo: l.title,
      tipo: l.kind === "SINGLE" ? "carta singola" : l.kind === "SEALED" ? `sigillato (${l.sealedType ? sealedLabels[l.sealedType] : "altro"})` : "gradata",
      carta: l.card ? `${l.card.name} ${l.card.number}${l.card.rarity ? `, ${l.card.rarity}` : ""}` : undefined,
      espansione: l.set ? (l.set.nameIt ? `${l.set.nameIt} (${l.set.name})` : l.set.name) : undefined,
      lingua: languageLabels[l.language] ?? l.language,
      condizione: l.condition ? conditionLabels[l.condition] : undefined,
      voto: l.grader ? `${l.grader} ${l.grade?.toString() ?? ""}`.trim() : undefined,
      prezzo: formatPrice(l.priceCents),
      prezzo_prima_dello_sconto: l.compareAtCents && l.compareAtCents > l.priceCents ? formatPrice(l.compareAtCents) : undefined,
      disponibili: l.stock,
      preordine_uscita: l.releaseDate && l.releaseDate > now ? l.releaseDate.toISOString().slice(0, 10) : undefined,
      descrizione: l.description ? l.description.slice(0, 300) : undefined,
      link: `${SITE}/${l.game.slug}/p/${l.id}`,
    })),
  };
}

async function shippingInfo() {
  const zones = await db.shippingZone.findMany({ orderBy: { baseCents: "asc" } });
  return {
    tempi: "Spedizione da Mantova entro 2 giorni lavorativi dal pagamento, sempre tracciata. Consegna stimata: Italia 2-4 giorni lavorativi, resto d'Europa 4-8.",
    zone: zones.map((z) => ({
      zona: z.name,
      paesi: z.countries.join(", "),
      costo: formatPrice(z.baseCents),
      gratis_da: z.freeOverCents ? formatPrice(z.freeOverCents) : "mai",
    })),
    pagina: `${SITE}/spedizioni`,
  };
}

type OrderWithItems = NonNullable<Awaited<ReturnType<typeof findOrder>>>;

const statusText: Record<string, string> = {
  PENDING: "in attesa di pagamento (pagamento non completato)",
  PAID: "pagato, in preparazione",
  SHIPPED: "spedito",
  DELIVERED: "consegnato",
  CANCELLED: "annullato",
  REFUNDED: "rimborsato",
};

function describeOrder(o: OrderWithItems) {
  return {
    numero: orderNumber(o.id),
    data: o.createdAt.toISOString().slice(0, 10),
    stato: statusText[o.status] ?? o.status,
    tracciamento: o.trackingNumber ?? undefined,
    totale: formatPrice(o.totalCents),
    articoli: o.items.map((i) => `${i.quantity} × ${i.titleSnapshot}`),
    pagina: `${SITE}/ordine/traccia?n=${orderNumber(o.id)}&email=${encodeURIComponent(o.email)}`,
  };
}

async function orderStatus(raw: unknown, ctx: ToolContext) {
  const input = orderInput.parse(raw);
  const n = input.numero.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (ctx.customerId && n.length >= 6) {
    const mine = await db.order.findFirst({ where: { id: { endsWith: n.toLowerCase() }, customerId: ctx.customerId }, include: { items: true } });
    if (mine) return describeOrder(mine);
  }
  if (!input.email) return { errore: "Serve anche l'email usata per l'ordine." };
  const order = await findOrder(n, input.email);
  return order ? describeOrder(order) : { errore: "Nessun ordine con questo numero e questa email. Chiedi al cliente di ricontrollarli nell'email di conferma." };
}

async function myOrders(ctx: ToolContext) {
  if (!ctx.customerId) return { errore: "Il cliente non ha fatto l'accesso." };
  const orders = await db.order.findMany({
    where: { customerId: ctx.customerId, status: { not: "PENDING" } },
    include: { items: true },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  return { ordini: orders.map(describeOrder) };
}

export async function runTool(name: string, input: unknown, ctx: ToolContext): Promise<{ content: string; isError: boolean }> {
  try {
    let result: unknown;
    if (name === "cerca_prodotti") result = await searchProducts(input);
    else if (name === "info_spedizioni") result = await shippingInfo();
    else if (name === "stato_ordine") result = await orderStatus(input, ctx);
    else if (name === "miei_ordini") result = await myOrders(ctx);
    else return { content: `Strumento sconosciuto: ${name}`, isError: true };
    return { content: JSON.stringify(result), isError: false };
  } catch (err) {
    if (err instanceof z.ZodError) return { content: `Parametri non validi: ${err.issues.map((i) => i.message).join("; ")}`, isError: true };
    console.error(`[assistant] strumento ${name}:`, err);
    return { content: "Errore interno nel leggere il catalogo, riprova più tardi.", isError: true };
  }
}
