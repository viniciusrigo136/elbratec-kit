/**
 * Normalização de telefone brasileiro para E.164 (+55DDDNÚMERO).
 * Usado para busca e exibição; o vínculo de identidade NÃO se baseia só no telefone (RN-36).
 */
export function normalizeBrPhone(input: string): string | null {
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length !== 10 && digits.length !== 11) return null;
  const ddd = Number(digits.slice(0, 2));
  if (ddd < 11 || ddd > 99) return null;
  if (digits.length === 11 && digits[2] !== '9') return null;
  return `+55${digits}`;
}

/** Máscara para logs e telas sem permissão: +55 11 9****-1234 */
export function maskPhone(e164: string): string {
  const d = e164.replace(/\D/g, '');
  if (d.length < 12) return '****';
  const ddd = d.slice(2, 4);
  const last = d.slice(-4);
  const first = d.slice(4, 5);
  return `+55 ${ddd} ${first}****-${last}`;
}

/** Exibição: +55 (11) 91234-5678 */
export function formatBrPhone(e164: string): string {
  const d = e164.replace(/\D/g, '').replace(/^55/, '');
  if (d.length === 11) return `+55 (${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `+55 (${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return e164;
}
