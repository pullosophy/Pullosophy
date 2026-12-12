"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { ADMIN_COOKIE, adminToken } from "@/lib/admin-auth";

async function requireAdmin() {
  const token = await adminToken();
  if (!token || (await cookies()).get(ADMIN_COOKIE)?.value !== token) redirect("/admin/login");
}

// "Carico rapido": inserisce molti prodotti in un colpo solo da una griglia.
// Se esiste gia' un prodotto identico (stessa carta, condizione e lingua; o stesso sigillato e lingua)
// non ne crea un doppione: somma la quantita' e aggiorna il prezzo.

const condition = z.enum(["MINT", "NEAR_MINT", "EXCELLENT", "GOOD", "LIGHT_PLAYED", "PLAYED", "POOR"]);
const sealedType = z.enum(["BOOSTER_PACK", "BOOSTER_BOX", "ELITE_TRAINER_BOX", "COLLECTION_BOX", "TIN", "BUNDLE", "BLISTER", "BUILD_BATTLE", "OTHER"]);

const singleRow = z.object({
  cardId: z.string().min(1),
  condition,
  language: z.string().min(2).max(5),
  qty: z.number().int().min(1).max(999),
  priceCents: z.number().int().min(1),
});

const sealedRow = z.object({
  setId: z.string().min(1),
  sealedType,
  title: z.string().trim().min(1).max(200),
  language: z.string().min(2).max(5),
  qty: z.number().int().min(1).max(9999),
  priceCents: z.number().int().min(1),
  images: z.array(z.string().url()).default([]),
});

export type BulkResult = { created: number; updated: number; error?: string };

export async function bulkSingles(input: { rows: unknown[]; publish: boolean; replace?: boolean }): Promise<BulkResult> {
  await requireAdmin();
  const parsed = z.object({ rows: z.array(singleRow).min(1).max(300), publish: z.boolean() }).safeParse(input);
  if (!parsed.success) return { created: 0, updated: 0, error: "Controlla le righe: quantita' e prezzo devono essere numeri validi." };
  const { rows, publish } = parsed.data;
  // replace: la quantita' scritta diventa quella in magazzino invece di sommarsi a quella che c'era.
  const replace = input.replace === true;

  const cards = await db.card.findMany({
    where: { id: { in: rows.map((r) => r.cardId) } },
    include: { set: { select: { id: true, name: true, nameIt: true, gameId: true } } },
  });
  const byId = new Map(cards.map((c) => [c.id, c]));
  const existing = await db.listing.findMany({
    where: { kind: "SINGLE", cardId: { in: rows.map((r) => r.cardId) } },
    select: { id: true, cardId: true, condition: true, language: true },
  });

  let created = 0;
  let updated = 0;
  await db.$transaction(async (tx) => {
    for (const r of rows) {
      const card = byId.get(r.cardId);
      if (!card) continue;
      const dup = existing.find((e) => e.cardId === r.cardId && e.condition === r.condition && e.language === r.language);
      if (dup) {
        await tx.listing.update({
          where: { id: dup.id },
          data: { stock: replace ? r.qty : { increment: r.qty }, priceCents: r.priceCents, published: publish || undefined },
        });
        updated++;
      } else {
        await tx.listing.create({
          data: {
            kind: "SINGLE",
            gameId: card.set.gameId,
            setId: card.setId,
            cardId: card.id,
            title: `${card.name} ${card.number} · ${card.set.nameIt ?? card.set.name}`,
            language: r.language,
            condition: r.condition,
            priceCents: r.priceCents,
            stock: r.qty,
            images: [],
            published: publish,
          },
        });
        created++;
      }
    }
  });
  revalidatePath("/admin/prodotti");
  revalidatePath("/");
  return { created, updated };
}

export async function bulkSealed(input: { rows: unknown[]; publish: boolean }): Promise<BulkResult> {
  await requireAdmin();
  const parsed = z.object({ rows: z.array(sealedRow).min(1).max(100), publish: z.boolean() }).safeParse(input);
  if (!parsed.success) return { created: 0, updated: 0, error: "Controlla le righe: titolo, quantita' e prezzo devono essere validi." };
  const { rows, publish } = parsed.data;

  const sets = await db.cardSet.findMany({ where: { id: { in: rows.map((r) => r.setId) } }, select: { id: true, gameId: true } });
  const byId = new Map(sets.map((s) => [s.id, s]));
  const existing = await db.listing.findMany({
    where: { kind: "SEALED", setId: { in: rows.map((r) => r.setId) } },
    select: { id: true, setId: true, sealedType: true, title: true, language: true },
  });

  let created = 0;
  let updated = 0;
  await db.$transaction(async (tx) => {
    for (const r of rows) {
      const set = byId.get(r.setId);
      if (!set) continue;
      const dup = existing.find(
        (e) => e.setId === r.setId && e.sealedType === r.sealedType && e.language === r.language && e.title.toLowerCase() === r.title.toLowerCase(),
      );
      if (dup) {
        await tx.listing.update({
          where: { id: dup.id },
          data: { stock: { increment: r.qty }, priceCents: r.priceCents, published: publish || undefined },
        });
        updated++;
      } else {
        await tx.listing.create({
          data: {
            kind: "SEALED",
            gameId: set.gameId,
            setId: set.id,
            title: r.title,
            language: r.language,
            sealedType: r.sealedType,
            priceCents: r.priceCents,
            stock: r.qty,
            images: r.images,
            published: publish,
          },
        });
        created++;
      }
    }
  });
  revalidatePath("/admin/prodotti");
  revalidatePath("/");
  return { created, updated };
}
