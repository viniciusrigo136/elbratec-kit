import type { Logger } from '../logger';

export interface QueueMsg {
  msg_id: string;
  read_ct: number;
  message: unknown;
}

/**
 * Laço genérico de fila pgmq: lê com tempo de visibilidade, processa, arquiva.
 * Falha: volta para a fila quando o tempo expira; no limite de tentativas vai para a fila de falhas (DLQ).
 */
export async function processOne(opts: {
  name: string;
  read: () => Promise<QueueMsg | undefined>;
  finish: (msgId: string, ok: boolean, error: string | null, dead: boolean) => Promise<void>;
  handle: (msg: QueueMsg) => Promise<void>;
  onDead?: (msg: QueueMsg, error: string) => Promise<void>;
  maxAttempts: number;
  logger: Logger;
}): Promise<boolean> {
  const msg = await opts.read();
  if (!msg) return false;
  try {
    await opts.handle(msg);
    await opts.finish(msg.msg_id, true, null, false);
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    const dead = msg.read_ct >= opts.maxAttempts;
    if (dead && opts.onDead) await opts.onDead(msg, error).catch(() => undefined);
    await opts.finish(msg.msg_id, false, error, dead);
    opts.logger.error(`falha na fila ${opts.name}`, {
      msg_id: msg.msg_id,
      attempt: msg.read_ct,
      dead,
      error,
    });
  }
  return true;
}
