import Link from "next/link";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/format";
import { launchChecks } from "@/lib/launch-checks";

export default async function AdminHome() {
  const [published, drafts, toShip, paid, checks] = await Promise.all([
    db.listing.count({ where: { published: true, stock: { gt: 0 } } }),
    db.listing.count({ where: { published: false } }),
    db.order.count({ where: { status: "PAID" } }),
    db.order.aggregate({ where: { status: { in: ["PAID", "SHIPPED", "DELIVERED"] } }, _sum: { totalCents: true } }),
    launchChecks(),
  ]);
  const missing = checks.filter((c) => !c.ok);
  const stats = [
    { label: "Prodotti in vendita", value: published, href: "/admin/prodotti" },
    { label: "Bozze", value: drafts, href: "/admin/prodotti" },
    { label: "Ordini da spedire", value: toShip, href: "/admin/ordini" },
    { label: "Incassato", value: formatPrice(paid._sum.totalCents ?? 0), href: "/admin/ordini" },
  ];
  return (
    <div className="space-y-6">
      <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="rounded-lg border border-black/10 p-4">
            <p className="text-sm opacity-70">{s.label}</p>
            <p className="text-2xl font-semibold mt-1">{s.value}</p>
          </Link>
        ))}
      </div>
      <section className="rounded-lg border border-black/10 p-4">
        <h2 className="font-semibold">
          Pronti al lancio? {missing.length === 0 ? "✅ Tutto a posto" : `${checks.length - missing.length} su ${checks.length}`}
        </h2>
        <ul className="mt-3 grid gap-2 text-sm md:grid-cols-2">
          {checks.map((c) => (
            <li key={c.label} className="flex gap-2">
              <span>{c.ok ? "✅" : "⬜"}</span>
              <span>
                <span className={c.ok ? "" : "font-medium"}>{c.label}</span>
                <span className="block text-xs opacity-60">{c.hint}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <div className="flex flex-wrap gap-3">
        <Link href="/admin/carico-rapido" className="inline-block rounded bg-brand px-5 py-2 font-medium text-white">
          ⚡ Carico rapido (tante carte insieme)
        </Link>
        <Link href="/admin/prodotti/nuovo" className="inline-block rounded bg-foreground text-background px-5 py-2 font-medium">
          + Nuovo prodotto
        </Link>
      </div>
    </div>
  );
}
