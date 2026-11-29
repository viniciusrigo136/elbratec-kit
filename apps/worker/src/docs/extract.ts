import { extractText, getDocumentProxy } from 'unpdf';

export interface PageText {
  page: number;
  content: string;
  has_text: boolean;
}

/** Abaixo disso a página é tratada como imagem (OCR pendente — provedor de visão ainda não configurado). */
const MIN_CHARS = 20;

/** Extrai o texto de cada página, preservando a numeração original (spec §11: "preservar original e páginas"). */
export async function extractPages(pdfBytes: Uint8Array): Promise<PageText[]> {
  const pdf = await getDocumentProxy(pdfBytes);
  const { text } = await extractText(pdf, { mergePages: false });
  return text.map((raw, i) => {
    const content = normalize(raw);
    return { page: i + 1, content, has_text: content.replace(/\s/g, '').length >= MIN_CHARS };
  });
}

export function normalize(text: string): string {
  return text
    .replaceAll('\u0000', '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
