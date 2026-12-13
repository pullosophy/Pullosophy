// Ordina le carte come nel raccoglitore: per numero nel set ("4/102" prima di "10/102"),
// poi le serie speciali con prefisso (es. "TG01", "SV-P 001") dopo quelle normali.
type Key = [prefix: string, num: number, rest: string];

function numberKey(number: string | null | undefined): Key {
  const s = (number ?? "").split("/")[0].trim().toUpperCase();
  const m = s.match(/^(\D*?)\s*(\d+)(.*)$/);
  return m ? [m[1], Number(m[2]), m[3]] : [s || "￿", Number.POSITIVE_INFINITY, ""];
}

export function compareCardNumbers(a: string | null | undefined, b: string | null | undefined): number {
  const [pa, na, ra] = numberKey(a);
  const [pb, nb, rb] = numberKey(b);
  if (pa !== pb) return pa === "" ? -1 : pb === "" ? 1 : pa.localeCompare(pb);
  if (na !== nb) return na - nb;
  return ra.localeCompare(rb);
}
