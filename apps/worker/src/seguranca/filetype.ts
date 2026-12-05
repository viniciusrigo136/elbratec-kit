/**
 * Formato REAL do arquivo pelos primeiros bytes (não confia na extensão nem no tipo informado pelo navegador/WhatsApp).
 */
export function sniffMime(b: Uint8Array): string | null {
  const s = (start: number, sig: number[]) => sig.every((v, i) => b[start + i] === v);
  const ascii = (start: number, len: number) =>
    String.fromCharCode(...b.subarray(start, start + len));
  if (b.length < 4) return null;
  if (s(0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (s(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (ascii(0, 4) === 'GIF8') return 'image/gif';
  if (ascii(0, 5) === '%PDF-') return 'application/pdf';
  if (ascii(0, 4) === 'OggS') return 'audio/ogg';
  if (ascii(0, 3) === 'ID3' || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4);
    if (['heic', 'heix', 'mif1', 'msf1', 'heim', 'heis'].includes(brand)) return 'image/heic';
    if (brand === 'qt  ') return 'video/quicktime';
    if (['M4A ', 'M4B '].includes(brand)) return 'audio/mp4';
    return 'video/mp4';
  }
  if (s(0, [0x4d, 0x5a])) return 'application/x-msdownload'; // executável Windows
  if (s(0, [0x7f, 0x45, 0x4c, 0x46])) return 'application/x-executable'; // ELF
  if (s(0, [0x50, 0x4b, 0x03, 0x04])) return 'application/zip';
  if (isText(b)) return 'text/plain';
  return null;
}

function isText(b: Uint8Array) {
  const n = Math.min(b.length, 4096);
  for (let i = 0; i < n; i++) {
    const c = b[i]!;
    if (c === 0) return false;
    if (c < 0x09 || (c > 0x0d && c < 0x20 && c !== 0x1b)) return false;
  }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(0, n));
    return true;
  } catch {
    return false;
  }
}

/** Tipos informados que são compatíveis com o formato real detectado. */
export function compatible(declared: string, real: string | null): boolean {
  if (!real) return false;
  if (declared === real) return true;
  const families: string[][] = [
    ['video/mp4', 'audio/mp4', 'video/quicktime'],
    ['text/plain', 'text/csv'],
    ['audio/aac', 'audio/mp4'],
  ];
  return families.some((f) => f.includes(declared) && f.includes(real));
}

/** PDF com conteúdo ativo (script, execução, arquivo embutido) é tratado como suspeito. */
export function pdfActiveContent(b: Uint8Array): string[] {
  const text = Buffer.from(b).toString('latin1');
  const found: string[] = [];
  const checks: [RegExp, string][] = [
    [/\/JavaScript\b|\/JS\b/, 'PDF com JavaScript'],
    [/\/Launch\b/, 'PDF que executa programa (/Launch)'],
    [/\/EmbeddedFile\b/, 'PDF com arquivo embutido'],
    [/\/AA\b[\s\S]{0,200}\/JS/, 'PDF com ação automática'],
    [/\/XFA\b/, 'PDF com formulário XFA'],
  ];
  for (const [re, label] of checks) if (re.test(text)) found.push(label);
  return found;
}
