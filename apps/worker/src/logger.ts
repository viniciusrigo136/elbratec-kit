import { maskPhone } from '@elbratec/shared';

type Level = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const SECRET_KEYS = /(token|secret|password|senha|authorization|api[_-]?key|cookie)/i;
const SECRET_VALUES = [
  /sb_secret_[A-Za-z0-9_-]+/g,
  /sk-(ant-)?[A-Za-z0-9_-]{16,}/g,
  /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
];
const PHONE = /\+55\d{10,11}/g;

/** Remove segredos e mascara telefones antes de qualquer log (PERMISSOES_E_SEGURANCA.md §4). */
export function redact(value: unknown, key = ''): unknown {
  if (key && SECRET_KEYS.test(key)) return '[removido]';
  if (typeof value === 'string') {
    let out = value;
    for (const re of SECRET_VALUES) out = out.replace(re, '[removido]');
    return out.replace(PHONE, (p) => maskPhone(p));
  }
  if (Array.isArray(value)) return value.map((v) => redact(v));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k)]));
  }
  return value;
}

export function createLogger(minLevel: Level = 'info') {
  const log = (level: Level, msg: string, data?: Record<string, unknown>) => {
    if (ORDER[level] < ORDER[minLevel]) return;
    const line = {
      ts: new Date().toISOString(),
      level,
      msg,
      ...(data ? (redact(data) as object) : {}),
    };
    (level === 'error' ? process.stderr : process.stdout).write(JSON.stringify(line) + '\n');
  };
  return {
    debug: (m: string, d?: Record<string, unknown>) => log('debug', m, d),
    info: (m: string, d?: Record<string, unknown>) => log('info', m, d),
    warn: (m: string, d?: Record<string, unknown>) => log('warn', m, d),
    error: (m: string, d?: Record<string, unknown>) => log('error', m, d),
  };
}
export type Logger = ReturnType<typeof createLogger>;
