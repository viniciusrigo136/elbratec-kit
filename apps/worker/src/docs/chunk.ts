import type { PageText } from './extract';

export interface Chunk {
  index: number;
  page_from: number;
  page_to: number;
  section_path: string[];
  content: string;
  tokens: number;
}

export interface ChunkOptions {
  /** ~700 tokens (≈ 4 caracteres por token em pt-BR) */
  maxChars: number;
  /** sobreposição ≈ 15% */
  overlapChars: number;
  minChars: number;
}

export const DEFAULT_CHUNK_OPTIONS: ChunkOptions = {
  maxChars: 2800,
  overlapChars: 400,
  minChars: 600,
};

const NUMBERED_HEADING = /^(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+([A-ZÀ-Ú][^\n]{2,90})$/;

interface Block {
  page: number;
  section: string[];
  text: string;
}

/** Título numerado ("3.2 Configuração de rede") ou linha curta toda em maiúsculas. */
export function detectHeading(line: string): { level: number; title: string } | null {
  const trimmed = line.trim();
  const m = NUMBERED_HEADING.exec(trimmed);
  if (m) return { level: m[1]!.split('.').length, title: `${m[1]} ${m[2]!.trim()}` };
  const letters = trimmed.replace(/[^A-Za-zÀ-ú]/g, '');
  if (
    trimmed.length >= 4 &&
    trimmed.length <= 70 &&
    letters.length >= 4 &&
    trimmed === trimmed.toUpperCase() &&
    !/[.:;]$/.test(trimmed)
  ) {
    return { level: 1, title: trimmed };
  }
  return null;
}

function toBlocks(pages: PageText[]): Block[] {
  const blocks: Block[] = [];
  let section: string[] = [];
  for (const p of pages) {
    if (!p.has_text) continue;
    for (const para of p.content.split(/\n{2,}/)) {
      const lines = para.split('\n');
      const body: string[] = [];
      for (const line of lines) {
        const h = detectHeading(line);
        if (h) {
          if (body.length) blocks.push({ page: p.page, section, text: body.splice(0).join('\n') });
          section = [...section.slice(0, h.level - 1), h.title];
        } else if (line.trim()) {
          body.push(line.trim());
        }
      }
      if (body.length) blocks.push({ page: p.page, section, text: body.join('\n') });
    }
  }
  return blocks;
}

/**
 * Divide o texto em trechos que nunca misturam seções diferentes e sempre sabem de que página vieram.
 * Parágrafos maiores que o limite são quebrados em frases.
 */
export function chunkPages(pages: PageText[], opts: ChunkOptions = DEFAULT_CHUNK_OPTIONS): Chunk[] {
  const chunks: Chunk[] = [];
  let buf = '';
  let from = 0;
  let to = 0;
  let section: string[] = [];

  const flush = (carryOverlap: boolean) => {
    const content = buf.trim();
    if (!content) return;
    chunks.push({
      index: chunks.length,
      page_from: from,
      page_to: to,
      section_path: section,
      content,
      tokens: Math.ceil(content.length / 4),
    });
    buf = carryOverlap ? tailAtWordBoundary(content, opts.overlapChars) : '';
    if (!carryOverlap) from = 0;
  };

  for (const block of toBlocks(pages)) {
    const sameSection = block.section.join('>') === section.join('>');
    if (!sameSection && buf.trim().length > 0) {
      flush(false);
    }
    section = block.section;
    for (const piece of splitLong(block.text, opts.maxChars - opts.overlapChars)) {
      if (buf && buf.length + piece.length + 1 > opts.maxChars) {
        flush(true);
        from = block.page;
      }
      if (!buf.trim()) from = block.page;
      buf = buf ? `${buf}\n${piece}` : piece;
      to = block.page;
    }
  }
  flush(false);
  return mergeTinyTail(chunks, opts.minChars);
}

function splitLong(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const sentences = text.split(/(?<=[.!?;])\s+/);
  const out: string[] = [];
  let cur = '';
  for (const s of sentences) {
    if (cur && cur.length + s.length + 1 > max) {
      out.push(cur);
      cur = '';
    }
    if (s.length > max) {
      for (let i = 0; i < s.length; i += max) out.push(s.slice(i, i + max));
    } else {
      cur = cur ? `${cur} ${s}` : s;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function tailAtWordBoundary(text: string, size: number): string {
  if (text.length <= size) return text;
  const tail = text.slice(-size);
  const cut = tail.indexOf(' ');
  return cut > 0 ? tail.slice(cut + 1) : tail;
}

/** Último trecho muito curto da mesma seção é unido ao anterior */
function mergeTinyTail(chunks: Chunk[], minChars: number): Chunk[] {
  if (chunks.length < 2) return chunks;
  const last = chunks[chunks.length - 1]!;
  const prev = chunks[chunks.length - 2]!;
  if (
    last.content.length < minChars &&
    last.section_path.join('>') === prev.section_path.join('>')
  ) {
    const content = `${prev.content}\n${last.content}`;
    chunks.splice(-2, 2, {
      ...prev,
      page_to: last.page_to,
      content,
      tokens: Math.ceil(content.length / 4),
    });
  }
  return chunks.map((c, i) => ({ ...c, index: i }));
}

/** Cabeçalho de contexto usado no embedding (não fica no texto exibido) */
export function contextHeader(title: string, c: Chunk): string {
  const pages = c.page_from === c.page_to ? `p. ${c.page_from}` : `p. ${c.page_from}–${c.page_to}`;
  return `[${[title, c.section_path.join(' > '), pages].filter(Boolean).join(' | ')}]`;
}
