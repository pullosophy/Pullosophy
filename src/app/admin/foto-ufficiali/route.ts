import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { findCandidates, groups, storeOfficialImage } from "@/lib/official-images";

export const runtime = "nodejs";

// Foto ufficiali per un sigillato (protetto dal middleware /admin).
// GET ?listingId=… oppure ?setId=…&title=…&sealedType=…  [&groupId=… per scegliere l'espansione a mano]
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  let setId = q.get("setId") ?? "";
  let title = q.get("title") ?? "";
  let sealedType = q.get("sealedType") || null;
  const listingId = q.get("listingId");
  if (listingId) {
    const l = await db.listing.findUnique({ where: { id: listingId }, select: { setId: true, title: true, sealedType: true } });
    if (!l) return NextResponse.json({ error: "Prodotto non trovato" }, { status: 404 });
    setId = l.setId ?? "";
    title = l.title;
    sealedType = l.sealedType;
  }
  const set = setId
    ? await db.cardSet.findUnique({ where: { id: setId }, select: { name: true, releaseDate: true, game: { select: { slug: true } } } })
    : null;
  const gameSlug = set?.game.slug ?? "pokemon";
  const groupId = Number(q.get("groupId")) || undefined;
  try {
    const found = await findCandidates({
      gameSlug,
      setName: set?.name ?? title,
      releaseDate: set?.releaseDate ?? null,
      title,
      sealedType,
      groupId,
    });
    const allGroups = q.get("withGroups") || found.groups.length === 0 ? (await groups(gameSlug)).map((g) => ({ id: g.groupId, name: g.name })) : undefined;
    return NextResponse.json({
      groups: found.groups.map((g) => ({ id: g.groupId, name: g.name })),
      candidates: found.candidates.slice(0, 16),
      allGroups,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Errore" }, { status: 502 });
  }
}

// POST { productId } → salva la foto grande su Vercel Blob e restituisce l'URL.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { productId?: unknown };
  const productId = Number(body.productId);
  if (!Number.isInteger(productId) || productId <= 0) return NextResponse.json({ error: "Prodotto non valido" }, { status: 400 });
  try {
    return NextResponse.json({ url: await storeOfficialImage(productId) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Errore" }, { status: 502 });
  }
}
