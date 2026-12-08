import Link from "next/link";
import { getT } from "@/lib/i18n";

// Pagina 404 del negozio (link vecchi, prodotti rimossi): rimanda alla home e al catalogo.
export default async function NotFound() {
  const { t } = await getT();
  return (
    <section className="mx-auto max-w-xl space-y-6 py-16 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.3em] text-brand">404</p>
      <h1 className="font-display text-6xl">{t.notFound.title}</h1>
      <p className="text-black/60">{t.notFound.text}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/" className="rounded-full bg-foreground px-6 py-3 font-semibold text-white hover:bg-brand">
          {t.notFound.home}
        </Link>
        <Link href="/pokemon" className="rounded-full border border-line px-6 py-3 font-semibold hover:border-foreground">
          {t.notFound.catalog}
        </Link>
      </div>
    </section>
  );
}
