import * as Tabs from '@radix-ui/react-tabs';
import { ConversationList } from './ConversationList';
import { ConversationThread, type ThreadActions } from './ConversationThread';
import { useSyncExternalStore, type ReactNode } from 'react';
import { ContextPanel } from './ContextPanel';
import type { ConversationDetail, ConversationSummary } from './types';

export interface CentralAtendimentoProps extends ThreadActions {
  contextActions?: ReactNode;
  /** Mensagem acima da lista (ex.: erro de carregamento, integração não configurada). */
  listNotice?: ReactNode;
  conversations: ConversationSummary[];
  detail?: ConversationDetail;
  onSelect: (id: string) => void;
  onTakeOver: () => void;
  onReturnToAi: () => void;
  mobileTab: MobileTab;
  onMobileTabChange: (tab: MobileTab) => void;
  freshIds?: ReadonlySet<string>;
  now?: Date;
}

const WIDE = '(min-width: 1280px)';
function subscribe(cb: () => void) {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
/** Monta só o layout da largura atual (evita duas cópias da lista, do chat e do composer). */
function useWide() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

export type MobileTab = 'conversas' | 'chat' | 'contexto';

/**
 * Central de atendimento: três áreas (spec §4.1).
 * Computador (≥1280px): lista | chat | contexto lado a lado.
 * Telas menores: as mesmas áreas em abas.
 */
export function CentralAtendimento(props: CentralAtendimentoProps) {
  const { conversations, detail, onSelect, onTakeOver, onReturnToAi, freshIds, now } = props;

  const wide = useWide();
  const list = (
    <>
      {props.listNotice}
      <ConversationList
        conversations={conversations}
        selectedId={detail?.summary.id}
        onSelect={onSelect}
        now={now}
      />
    </>
  );
  const thread = detail ? (
    <ConversationThread
      detail={detail}
      onTakeOver={onTakeOver}
      onReturnToAi={onReturnToAi}
      freshIds={freshIds}
      onSend={props.onSend}
      onNote={props.onNote}
      canReply={props.canReply}
      controlBusy={props.controlBusy}
      ownedByMe={props.ownedByMe}
      suggestionPanel={props.suggestionPanel}
      draft={props.draft}
    />
  ) : (
    <p className="p-8 text-muted">Escolha uma conversa na lista para ver o histórico.</p>
  );
  const context = detail ? <ContextPanel detail={detail} actions={props.contextActions} /> : null;

  if (wide)
    return (
      <div className="grid min-h-0 flex-1 grid-cols-[340px_minmax(0,1fr)_380px] grid-rows-[minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col border-r border-line">{list}</div>
        <div className="flex min-h-0 flex-col">{thread}</div>
        <div className="flex min-h-0 flex-col border-l border-line">{context}</div>
      </div>
    );

  return (
    <Tabs.Root
      value={props.mobileTab}
      onValueChange={(v) => props.onMobileTabChange(v as MobileTab)}
      className="flex min-h-0 flex-1 flex-col"
    >
      <Tabs.List
        aria-label="Áreas do atendimento"
        className="grid shrink-0 grid-cols-3 border-b border-line"
      >
        {(
          [
            ['conversas', 'Conversas'],
            ['chat', 'Chat'],
            ['contexto', 'Contexto'],
          ] as const
        ).map(([value, label]) => (
          <Tabs.Trigger
            key={value}
            value={value}
            disabled={value !== 'conversas' && !detail}
            className="h-12 border-b-2 border-transparent focus-visible:outline-offset-[-3px] text-sm font-medium text-muted data-[state=active]:border-brand data-[state=active]:text-ink disabled:opacity-40"
          >
            {label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <Tabs.Content value="conversas" className="flex min-h-0 flex-1 flex-col">
        {list}
      </Tabs.Content>
      <Tabs.Content value="chat" className="flex min-h-0 flex-1 flex-col">
        {thread}
      </Tabs.Content>
      <Tabs.Content value="contexto" className="flex min-h-0 flex-1 flex-col">
        {context}
      </Tabs.Content>
    </Tabs.Root>
  );
}
