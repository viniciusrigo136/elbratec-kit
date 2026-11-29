import type { PageText } from './extract';

export interface DetectedDiscrepancy {
  field: string;
  found: string;
  expected: string;
  page: number | null;
  description: string;
}

// "20/30/40 kW", "7-40kW", "120 – 240 kW", "320kW"
const POWER_RE = /((?:\d{1,4}(?:[.,]\d+)?\s*[/\-–]\s*)*\d{1,4}(?:[.,]\d+)?)\s*kw\b/gi;

export function powersIn(text: string): number[] {
  const found = new Set<number>();
  for (const m of text.matchAll(POWER_RE)) {
    for (const n of m[1]!.split(/[/\-–]/)) {
      const v = Number(n.trim().replace(',', '.'));
      if (Number.isFinite(v) && v > 0 && v < 10000) found.add(v);
    }
  }
  return [...found].toSorted((a, b) => a - b);
}

const fmt = (list: number[]) => `${list.join(', ')} kW`;
const sameSet = (a: number[], b: number[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Divergências automáticas e determinísticas (spec §11.1, ADR-010). Não concilia: registra para validação humana.
 * 1) potências do nome do arquivo/metadados ≠ potências da capa;
 * 2) potências citadas em listas de modelos internas que não estão na capa.
 */
export function detectDiscrepancies(input: {
  fileName: string;
  title: string;
  powerRange: string | null;
  pages: PageText[];
}): DetectedDiscrepancy[] {
  const out: DetectedDiscrepancy[] = [];
  const cover = input.pages.find((p) => p.has_text);
  if (!cover) return out;
  const coverPowers = powersIn(cover.content.split('\n').slice(0, 25).join('\n'));
  if (coverPowers.length === 0) return out;

  const filePowers = powersIn(input.fileName.replace(/[_]+/g, ' ').replace(/(\d)kw/gi, '$1 kW'));
  if (filePowers.length && !sameSet(filePowers, coverPowers)) {
    out.push({
      field: 'potencia',
      found: fmt(filePowers),
      expected: fmt(coverPowers),
      page: cover.page,
      description: `O nome do arquivo indica ${fmt(filePowers)}, mas a capa indica ${fmt(coverPowers)}. Confirmar com etiqueta/fabricante a quais modelos o documento se aplica.`,
    });
  }
  const metaPowers = powersIn(`${input.title} ${input.powerRange ?? ''}`);
  if (metaPowers.length && !sameSet(metaPowers, coverPowers) && !sameSet(metaPowers, filePowers)) {
    out.push({
      field: 'potencia',
      found: fmt(metaPowers),
      expected: fmt(coverPowers),
      page: cover.page,
      description: `O cadastro do documento indica ${fmt(metaPowers)}, mas a capa indica ${fmt(coverPowers)}.`,
    });
  }

  const coverSet = new Set(coverPowers);
  const extra = new Map<number, number>();
  for (const p of input.pages) {
    if (!p.has_text || p.page === cover.page) continue;
    for (const line of p.content.split('\n')) {
      if (!/\bmodel/i.test(line)) continue;
      for (const v of powersIn(line)) if (!coverSet.has(v) && !extra.has(v)) extra.set(v, p.page);
    }
  }
  if (extra.size) {
    const list = [...extra.keys()].toSorted((a, b) => a - b);
    out.push({
      field: 'modelos_cobertos',
      found: fmt(list),
      expected: fmt(coverPowers),
      page: [...extra.values()][0] ?? null,
      description: `Listas de modelos internas citam ${fmt(list)}, que não aparecem na capa (${fmt(coverPowers)}). Validar quais modelos o documento cobre antes de publicar dados críticos.`,
    });
  }
  return out;
}
