"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { ADMIN_COOKIE, adminToken } from "@/lib/admin-auth";
import { confidentPick, findCandidates, storeOfficialImage } from "@/lib/official-images";

async function requireAdmin() {
  const token = await adminToken();
  if (!token || (await cookies()).get(ADMIN_COOKIE)?.value !== token) redirect("/admin/login");
}

function refresh() {
  revalidatePath("/admin/prodotti");
  revalidatePath("/admin/prodotti/foto-sigillati");
  revalidatePath("/", "layout");
}

// Mette una foto ufficiale (già scelta) come foto principale del prodotto.
// `replaceFirst`: sostituisce la foto principale invece di aggiungerne una davanti.
export async function applyOfficialImage(listingId: string, productId: number, replaceFirst = false): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  try {
    const listing = await db.listing.findUnique({ where: { id: listingId }, select: { images: true } });
    if (!listing) return { ok: false, error: "Prodotto non trovato" };
    const url = await storeOfficialImage(productId);
    await db.listing.update({ where: { id: listingId }, data: { images: [url, ...(replaceFirst ? listing.images.slice(1) : listing.images)] } });
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Errore" };
  }
}

// Toglie la foto principale di un prodotto (per rimediare a una scelta sbagliata).
export async function clearImages(listingId: string) {
  await requireAdmin();
  const l = await db.listing.findUnique({ where: { id: listingId }, select: { images: true } });
  if (!l) return;
  await db.listing.update({ where: { id: listingId }, data: { images: l.images.slice(1) } });
  refresh();
}

// Automatico: assegna la foto solo quando la scelta è sicura (es. una sola "Busta" o un solo "ETB" nell'espansione).
export async function autoOfficialImage(listingId: string): Promise<{ status: "done" | "unsure" | "none" | "error"; name?: string; error?: string }> {
  await requireAdmin();
  try {
    const l = await db.listing.findUnique({
      where: { id: listingId },
      select: { title: true, sealedType: true, images: true, set: { select: { name: true, releaseDate: true, game: { select: { slug: true } } } } },
    });
    if (!l) return { status: "error", error: "Prodotto non trovato" };
    if (l.images.length > 0) return { status: "done" };
    const { candidates } = await findCandidates({
      gameSlug: l.set?.game.slug ?? "pokemon",
      setName: l.set?.name ?? l.title,
      releaseDate: l.set?.releaseDate ?? null,
      title: l.title,
      sealedType: l.sealedType,
    });
    if (!candidates.length) return { status: "none" };
    const pick = confidentPick(candidates);
    if (!pick) return { status: "unsure" };
    const url = await storeOfficialImage(pick.productId);
    await db.listing.update({ where: { id: listingId }, data: { images: [url] } });
    refresh();
    return { status: "done", name: pick.name };
  } catch (e) {
    return { status: "error", error: e instanceof Error ? e.message : "Errore" };
  }
}
