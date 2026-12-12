"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { ADMIN_COOKIE, adminToken } from "@/lib/admin-auth";

async function requireAdmin() {
  const token = await adminToken();
  if (!token || (await cookies()).get(ADMIN_COOKIE)?.value !== token) redirect("/admin/login");
}

// Toglie un prodotto doppione. Se qualcuno l'ha gia' ordinato non si puo' cancellare (serve allo storico
// dell'ordine): lo nascondiamo dal sito e mettiamo la quantita' a zero.
export async function removeDuplicate(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const orders = await db.orderItem.count({ where: { listingId: id } });
  if (orders > 0) {
    await db.listing.update({ where: { id }, data: { stock: 0, published: false } });
  } else {
    await db.listing.delete({ where: { id } });
  }
  revalidatePath("/admin/prodotti");
  revalidatePath("/admin/prodotti/doppioni");
  revalidatePath("/");
}

// Corregge la quantita' di un prodotto (es. raddoppiata da un secondo Carico rapido).
export async function setStock(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const stock = Math.floor(Number(formData.get("stock")));
  if (!id || !Number.isFinite(stock) || stock < 0 || stock > 9999) return;
  await db.listing.update({ where: { id }, data: { stock } });
  revalidatePath("/admin/prodotti");
  revalidatePath("/admin/prodotti/doppioni");
  revalidatePath("/");
}
