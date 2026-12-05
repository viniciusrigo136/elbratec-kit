import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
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
import { errorMessage } from '@/lib/errors';
import type { ChatMessage, ConversationDetail } from './types';

export interface ThreadActions {
  /** Envia ao cliente (só com a conversa sob seu controle). */
  onSend?: (body: string) => Promise<unknown>;
  /** Nota interna: nunca vai ao cliente; permitida mesmo com a IA conduzindo. */
  onNote?: (body: string) => Promise<unknown>;
  /** Você é o responsável humano atual (o banco exige isso para enviar). */
  canReply?: boolean;
  /** Ação de controle em andamento (assumir/devolver). */
  controlBusy?: boolean;
  /** false quando a conversa está com humano, mas não com você (ou sem responsável): mostra "Assumir". */
  ownedByMe?: boolean;
  /** Painel interno de sugestões da IA (só com atendimento humano). */
  suggestionPanel?: ReactNode;
  /** Texto colocado no campo de resposta (ex.: sugestão escolhida); nonce muda a cada uso. */
  draft?: { text: string; nonce: number };
}

interface Props extends ThreadActions {
  detail: ConversationDetail;
  onTakeOver: () => void;
  onReturnToAi: () => void;
  /** Mensagens recém-chegadas (ids) recebem animação de entrada. */
  freshIds?: ReadonlySet<string>;
}

export function ConversationThread({
  detail,
  onTakeOver,
  onReturnToAi,
  freshIds,
  onSend,
  onNote,
  canReply,
  controlBusy,
  ownedByMe,
  suggestionPanel,
  draft,
}: Props) {
  const { summary } = detail;
  const human = summary.controlMode === 'human';
  const windowClosed =
    summary.channel === 'whatsapp' &&
    (!detail.windowExpiresAt || new Date(detail.windowExpiresAt).getTime() < Date.now());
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
        {/* "Assumir" fica sempre na mesma posição (à direita): quando a conversa passa para humano enquanto a tela
            está aberta, o botão não troca de lugar com "Devolver à IA" debaixo do cursor. */}
        <div className="ml-auto flex items-center gap-2">
          {human ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={onReturnToAi}
              disabled={controlBusy || summary.riskFlag}
              title={summary.riskFlag ? 'Conversa com risco permanece com humano' : undefined}
            >
              <Bot aria-hidden="true" className="size-4" /> Devolver à IA
            </Button>
          ) : null}
          {!human || ownedByMe === false ? (
            <Button variant="primary" size="sm" onClick={onTakeOver} disabled={controlBusy}>
              <UserRound aria-hidden="true" className="size-4" />{' '}
              {human && summary.controlOwner
                ? 'Assumir de ' + summary.controlOwner
                : 'Assumir conversa'}
            </Button>
          ) : null}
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
                  {ownedByMe === false && !summary.controlOwner ? (
                    <>Aguardando um atendente assumir. A IA não envia mensagens.</>
                  ) : (
                    <>
                      Atendimento humano: <strong>{summary.controlOwner ?? 'Você'}</strong>. A IA
                      não envia mensagens.
                    </>
                  )}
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

      {human && suggestionPanel ? suggestionPanel : null}
      {human && !suggestionPanel && detail.aiSuggestion ? (
        <AiSuggestion text={detail.aiSuggestion} />
      ) : null}
      {onSend || onNote ? (
        <LiveComposer
          canReply={Boolean(human && canReply)}
          human={human}
          ownerName={summary.controlOwner}
          windowClosed={windowClosed}
          onSend={onSend}
          onNote={onNote}
          draft={draft}
        />
      ) : (
        <Composer enabled={human} />
      )}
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

const MEDIA_LABEL: Record<string, string> = {
  image: 'Imagem recebida (análise de evidências na Fase 4)',
  audio: 'Áudio recebido (transcrição na Fase 4)',
  video: 'Vídeo recebido',
  document: 'Documento recebido',
  location: 'Localização compartilhada',
  interactive: 'Resposta de botão',
  reaction: 'Reação',
  unsupported: 'Conteúdo não suportado pelo canal',
};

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
            {msg.authorName ? `Nota interna de ${msg.authorName}` : 'Aviso do sistema'}, não enviada
            ao cliente
          </p>
          <p className="whitespace-pre-wrap">{msg.body}</p>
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
        {msg.mediaType && !msg.media?.length ? (
          <p className="mb-1 inline-flex items-center gap-1.5 text-xs text-muted">
            <FileImage aria-hidden="true" className="size-3.5" />
            {MEDIA_LABEL[msg.mediaType] ?? 'Conteúdo não suportado'}
          </p>
        ) : null}
        {msg.body ? <p className="whitespace-pre-wrap">{msg.body}</p> : null}
      </div>
      {msg.delivery === 'failed' && msg.error ? (
        <span role="note" className="max-w-full text-xs text-critical">
          Não enviada: {msg.error}
        </span>
      ) : null}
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

/** Composer ligado ao banco: resposta ao cliente (só o responsável) ou nota interna (qualquer membro). */
function LiveComposer({
  canReply,
  human,
  ownerName,
  windowClosed,
  onSend,
  onNote,
  draft,
}: {
  canReply: boolean;
  human: boolean;
  ownerName?: string;
  windowClosed: boolean;
  onSend?: (body: string) => Promise<unknown>;
  onNote?: (body: string) => Promise<unknown>;
  draft?: { text: string; nonce: number };
}) {
  const [mode, setMode] = useState<'reply' | 'note'>(canReply ? 'reply' : 'note');
  const [text, setText] = useState('');
  useEffect(() => {
    if (draft?.text) {
      setText(draft.text);
      setMode('reply');
    }
  }, [draft?.nonce, draft?.text]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    setMode(canReply ? 'reply' : 'note');
  }, [canReply]);

  const replyBlocked = mode === 'reply' && !canReply;
  const hint =
    mode === 'note' ? 'Nota interna, visível só para a equipe' : 'Escreva para o cliente';
  const blockedReason = !human
    ? 'Assuma a conversa para responder ao cliente.'
    : `A conversa está com ${ownerName ?? 'outro atendente'}. Só o responsável responde ao cliente.`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || replyBlocked) return;
    setPending(true);
    setError(null);
    try {
      await (mode === 'reply' ? onSend : onNote)?.(body);
      setText('');
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Responder"
      className="border-t border-line bg-surface p-3 lg:px-5"
    >
      <div role="radiogroup" aria-label="Tipo de mensagem" className="mb-2 flex gap-1">
        {(
          [
            ['reply', 'Resposta ao cliente'],
            ['note', 'Nota interna'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            onClick={() => setMode(value)}
            className={cn(
              'h-7 rounded-control px-2.5 text-xs font-medium',
              mode === value ? 'bg-ink text-surface' : 'text-muted hover:bg-sunken hover:text-ink',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {replyBlocked ? <p className="mb-2 text-sm text-muted">{blockedReason}</p> : null}
      {mode === 'reply' && canReply && windowClosed ? (
        <p role="note" className="mb-2 text-sm text-attention">
          A janela de 24 horas do WhatsApp está fechada: a mensagem só sai com um modelo aprovado
          pela Meta. O envio será registrado como falha até os modelos serem configurados.
        </p>
      ) : null}
      <div className="flex items-end gap-2">
        <label className="flex-1">
          <span className="sr-only">{hint}</span>
          <textarea
            rows={2}
            value={text}
            maxLength={4000}
            disabled={replyBlocked || pending}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit(e);
            }}
            placeholder={replyBlocked ? 'Assuma para escrever' : hint}
            className={cn(
              'block max-h-40 min-h-10 w-full resize-y rounded-control border px-3 py-2 text-[15px] placeholder:text-faint disabled:bg-sunken',
              mode === 'note'
                ? 'border-dashed border-line-strong bg-sunken/50'
                : 'border-line bg-surface',
            )}
          />
        </label>
        <Button
          variant="primary"
          size="md"
          disabled={replyBlocked || pending || !text.trim()}
          type="submit"
        >
          <SendHorizontal aria-hidden="true" className="size-4" />
          {pending ? 'Enviando' : mode === 'note' ? 'Registrar' : 'Enviar'}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-critical">
          {errorMessage(error)}
        </p>
      ) : null}
    </form>
  );
}
