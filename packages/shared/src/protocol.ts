/**
 * Formato do número de protocolo (RN-01). O número é GERADO SOMENTE no banco
 * (private.fn_next_protocol). Aqui apenas validamos/formatamos para exibição e busca.
 */
export const PROTOCOL_PREFIXES = ['ELB', 'RMA', 'OS'] as const;
export type ProtocolPrefix = (typeof PROTOCOL_PREFIXES)[number];

const PROTOCOL_RE = /^(ELB|RMA|OS)-(\d{4})(\d{2})(\d{2})-(\d{6})$/;

export interface ParsedProtocol {
  prefix: ProtocolPrefix;
  /** Data local (America/Sao_Paulo) codificada no número, AAAA-MM-DD. */
  date: string;
  sequence: number;
}

export function parseProtocol(value: string): ParsedProtocol | null {
  const match = PROTOCOL_RE.exec(value.trim().toUpperCase());
  if (!match) return null;
  const [, prefix, y, m, d, seq] = match as unknown as [
    string,
    ProtocolPrefix,
    string,
    string,
    string,
    string,
  ];
  const month = Number(m);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { prefix, date: `${y}-${m}-${d}`, sequence: Number(seq) };
}

export function isProtocol(value: string): boolean {
  return parseProtocol(value) !== null;
}

/**
 * Divide o número em segmentos para a exibição em "plaqueta".
 * Ex.: ELB-20261129-000001 → ['ELB', '20261129', '000001'].
 */
export function protocolSegments(value: string): [string, string, string] | null {
  const parsed = parseProtocol(value);
  if (!parsed) return null;
  const [prefix, date, seq] = value.trim().toUpperCase().split('-') as [string, string, string];
  return [prefix, date, seq];
}
