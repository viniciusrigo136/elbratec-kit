import { useEffect, useRef } from 'react';
import * as m from 'motion/react-m';
import { AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCheck,
  Clock,
  FileImage,
  Lightbulb,
  Paperclip,
  SendHorizontal,
  UserRound,
  X,
} from 'lucide-react';
import { Plate } from '@/components/ui/Plate';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { formatTime } from '@/lib/format';
import type { ChatMessage, ConversationDetail } from './types';

interface Props {
  detail: ConversationDetail;
  onTakeOver: () => void;
  onReturnToAi: () => void;
  /** Mensagens recém-chegadas (ids) recebem animação de entrada. */
  freshIds?: ReadonlySet<string>;
}

export function ConversationThread({ detail, onTakeOver, onReturnToAi, freshIds }: Props) {
  const { summary } = detail;
  const human = summary.controlMode === 'human';
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [detail.messages.length, summary.id]);

  return (
    <section aria-label={`Conversa com ${summary.contactName}`} className="flex min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3 lg:px-5">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{summary.contactName}</h2>
          <p className="tabular truncate text-xs text-muted">
            {summary.organizationName ? `${summary.organizationName}, ` : ''}
            {detail.phoneMasked}
          </p>
        </div>
        {summary.protocol ? <Plate value={summary.protocol} label="Protocolo" size="sm" /> : null}
        <div className="ml-auto flex items-center gap-2">
          {human ? (
            <Button variant="secondary" size="sm" onClick={onReturnToAi}>
              <Bot aria-hidden="true" className="size-4" /> Devolver à IA
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={onTakeOver}>
              <UserRound aria-hidden="true" className="size-4" /> Assumir conversa
            </Button>
          )}
        </div>
      </header>

      {/* Estado de controle: muda de forma visível quando alguém assume (motion responde à ação) */}
      <div className="relative border-b border-line">
        <AnimatePresence mode="popLayout" initial={false}>
          <m.p
            key={summary.controlMode}
            role="status"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              'flex items-center gap-2 px-4 py-2 text-sm lg:px-5',
              human ? 'bg-ink text-surface' : 'bg-brand-tint text-ink',
            )}
          >
            {human ? (
              <>
                <UserRound aria-hidden="true" className="size-4" />
                <span>
                  Atendimento humano: <strong>{summary.controlOwner ?? 'Você'}</strong>. A IA não
                  envia mensagens.
                </span>
              </>
            ) : (
              <>
                <Bot aria-hidden="true" className="size-4 text-brand" />
                <span>A assistente virtual está conduzindo. Assuma para responder você mesmo.</span>
              </>
            )}
          </m.p>
        </AnimatePresence>
      </div>

      {summary.riskFlag ? <RiskBanner /> : null}

      <ol
        aria-label="Mensagens"
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-sunken px-4 py-5 lg:px-6"
      >
        {detail.messages.map((msg) => (
          <MessageItem key={msg.id} msg={msg} fresh={freshIds?.has(msg.id) ?? false} />
        ))}
        <div ref={endRef} />
      </ol>

      {human && detail.aiSuggestion ? <AiSuggestion text={detail.aiSuggestion} /> : null}
      <Composer enabled={human} />
    </section>
  );
}

function RiskBanner() {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 border-b border-critical bg-critical-tint px-4 py-3 text-sm lg:px-5"
    >
      {/* Único movimento chamativo do sistema: chama atenção uma vez para risco elétrico */}
      <m.span
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: [0.6, 1.25, 1], opacity: 1 }}
        transition={{ duration: 0.5, times: [0, 0.6, 1] }}
        className="mt-0.5 text-critical"
      >
        <AlertTriangle aria-hidden="true" className="size-5" />
      </m.span>
      <div>
        <p className="font-semibold text-critical">Risco elétrico relatado</p>
        <p className="text-ink">
          Diagnóstico normal suspenso. Responsável técnico e plantão notificados. Não solicitar
          testes de recarga.
        </p>
      </div>
    </div>
  );
}

function DeliveryIcon({ state }: { state: ChatMessage['delivery'] }) {
  if (!state) return null;
  if (state === 'failed')
    return <X aria-label="Falha no envio" className="size-3.5 text-critical" />;
  if (state === 'queued') return <Clock aria-label="Na fila de envio" className="size-3.5" />;
  if (state === 'sent') return <Check aria-label="Enviada" className="size-3.5" />;
  return (
    <CheckCheck
      aria-label={state === 'read' ? 'Lida' : 'Entregue'}
      className={cn('size-3.5', state === 'read' && 'text-brand')}
    />
  );
}

function MessageItem({ msg, fresh }: { msg: ChatMessage; fresh: boolean }) {
  const outgoing = msg.author === 'ai' || msg.author === 'human';
  const authorLabel =
    msg.author === 'ai'
      ? 'Assistente virtual'
      : msg.author === 'human'
        ? (msg.authorName ?? 'Equipe')
        : msg.author === 'system'
          ? 'Sistema'
          : null;

  if (msg.internal) {
    return (
      <li className="self-center">
        <div className="max-w-md rounded-control border border-dashed border-line-strong bg-surface px-3 py-2 text-sm">
          <p className="text-xs font-semibold text-muted">
            Nota interna de {msg.authorName}, não enviada ao cliente
          </p>
          <p>{msg.body}</p>
        </div>
      </li>
    );
  }

  return (
    <m.li
      initial={fresh ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        'flex max-w-[min(560px,85%)] flex-col gap-1',
        outgoing ? 'self-end items-end' : 'self-start items-start',
      )}
    >
      {authorLabel ? (
        <span className="inline-flex items-center gap-1 text-xs text-muted">
          {msg.author === 'ai' ? <Bot aria-hidden="true" className="size-3.5" /> : null}
          {authorLabel}
        </span>
      ) : null}
      <div
        className={cn(
          'rounded-panel px-3.5 py-2.5 text-[15px] leading-relaxed',
          msg.author === 'customer' && 'rounded-tl-[3px] bg-surface',
          msg.author === 'ai' && 'rounded-tr-[3px] bg-brand-tint',
          msg.author === 'human' && 'rounded-tr-[3px] bg-ink text-surface',
        )}
      >
        {msg.media?.map((media) => (
          <button
            key={media.id}
            type="button"
            className="mb-2 flex w-56 flex-col items-start gap-2 rounded-control border border-line bg-sunken p-3 text-left text-sm text-ink last:mb-0"
          >
            <FileImage aria-hidden="true" className="size-6 text-muted" strokeWidth={1.5} />
            <span>{media.label}</span>
            <span className="text-xs text-muted">Ampliar imagem</span>
          </button>
        ))}
        {msg.body ? <p>{msg.body}</p> : null}
      </div>
      <span className="tabular inline-flex items-center gap-1 text-xs text-faint">
        {formatTime(msg.at)} <DeliveryIcon state={msg.delivery} />
      </span>
    </m.li>
  );
}

function AiSuggestion({ text }: { text: string }) {
  return (
    <aside
      aria-label="Sugestão interna da IA"
      className="flex items-start gap-3 border-t border-line bg-surface px-4 py-3 lg:px-5"
    >
      <Lightbulb aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="text-xs font-semibold text-muted">Sugestão da IA, visível só para a equipe</p>
        <p>{text}</p>
      </div>
      <Button size="sm" variant="secondary">
        Usar no rascunho
      </Button>
    </aside>
  );
}

function Composer({ enabled }: { enabled: boolean }) {
  return (
    <form
      className="flex items-end gap-2 border-t border-line bg-surface p-3 lg:px-5"
      onSubmit={(e) => e.preventDefault()}
      aria-label="Responder"
    >
      <Button
        variant="quiet"
        size="md"
        aria-label="Anexar arquivo"
        disabled={!enabled}
        className="w-10 px-0"
      >
        <Paperclip aria-hidden="true" className="size-4" />
      </Button>
      <label className="flex-1">
        <span className="sr-only">Mensagem</span>
        <textarea
          rows={1}
          disabled={!enabled}
          placeholder={enabled ? 'Escreva para o cliente' : 'Assuma para escrever'}
          className="block max-h-40 min-h-10 w-full resize-none rounded-control border border-line bg-surface px-3 py-2 text-[15px] placeholder:text-faint disabled:bg-sunken"
        />
      </label>
      <Button variant="primary" size="md" disabled={!enabled} type="submit">
        <SendHorizontal aria-hidden="true" className="size-4" /> Enviar
      </Button>
    </form>
  );
}
