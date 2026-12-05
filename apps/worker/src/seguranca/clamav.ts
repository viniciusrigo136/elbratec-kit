import { connect } from 'node:net';

/**
 * Cliente mínimo do clamd (protocolo INSTREAM por TCP). O ClamAV roda ao lado do worker; o arquivo nunca sai do servidor.
 */
export interface Antivirus {
  readonly engine: string;
  version(): Promise<string>;
  scan(bytes: Uint8Array): Promise<{ infected: boolean; threats: string[] }>;
}

function command(
  host: string,
  port: number,
  payload: Buffer | Buffer[],
  timeoutMs: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port });
    const chunks: Buffer[] = [];
    socket.setTimeout(timeoutMs, () =>
      socket.destroy(new Error('antivírus não respondeu a tempo')),
    );
    socket.on('connect', () => {
      for (const p of Array.isArray(payload) ? payload : [payload]) socket.write(p);
    });
    socket.on('data', (d) => chunks.push(d));
    socket.on('end', () =>
      resolve(Buffer.concat(chunks).toString('utf8').replace(/\0/g, '').trim()),
    );
    socket.on('error', reject);
  });
}

export class ClamdClient implements Antivirus {
  readonly engine = 'clamav';
  constructor(
    private readonly host: string,
    private readonly port: number,
    private readonly timeoutMs = 60_000,
  ) {}

  version() {
    return command(this.host, this.port, Buffer.from('zVERSION\0'), 5000);
  }

  async scan(bytes: Uint8Array) {
    const parts: Buffer[] = [Buffer.from('zINSTREAM\0')];
    const CHUNK = 64 * 1024;
    for (let i = 0; i < bytes.byteLength; i += CHUNK) {
      const piece = Buffer.from(bytes.subarray(i, i + CHUNK));
      const len = Buffer.alloc(4);
      len.writeUInt32BE(piece.byteLength);
      parts.push(len, piece);
    }
    parts.push(Buffer.alloc(4)); // fim do fluxo
    const reply = await command(this.host, this.port, parts, this.timeoutMs);
    if (/ OK$/.test(reply)) return { infected: false, threats: [] };
    const m = /: (.+) FOUND$/.exec(reply);
    if (m) return { infected: true, threats: [m[1]!] };
    throw new Error(`resposta inesperada do antivírus: ${reply.slice(0, 120)}`);
  }
}

export function antivirusFromEnv(env: Record<string, string | undefined>): Antivirus | null {
  if (!env.CLAMAV_HOST) return null;
  return new ClamdClient(env.CLAMAV_HOST, Number(env.CLAMAV_PORT ?? 3310));
}
