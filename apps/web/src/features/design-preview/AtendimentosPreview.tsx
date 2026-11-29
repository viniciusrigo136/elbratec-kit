import { useCallback, useState } from 'react';
import { CentralAtendimento, type MobileTab } from '@/features/atendimentos/CentralAtendimento';
import type { ConversationDetail } from '@/features/atendimentos/types';
import { DEMO_NOW, demoConversations, demoDetail } from './fixtures';

/**
 * Vitrine da central com DADOS DE DEMONSTRAÇÃO. Mesmos componentes da tela real;
 * as ações só alteram o estado local desta página.
 */
export function AtendimentosPreview() {
  const [conversations, setConversations] = useState(demoConversations);
  const [detail, setDetail] = useState<ConversationDetail>(demoDetail);
  const [tab, setTab] = useState<MobileTab>('chat');

  const setControl = useCallback((mode: 'ai' | 'human') => {
    const owner = mode === 'human' ? 'Você' : undefined;
    setDetail((d) => ({ ...d, summary: { ...d.summary, controlMode: mode, controlOwner: owner } }));
    setConversations((list) =>
      list.map((c) =>
        c.id === demoDetail.summary.id ? { ...c, controlMode: mode, controlOwner: owner } : c,
      ),
    );
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p
        role="note"
        className="shrink-0 border-b border-attention bg-attention-tint px-4 py-1.5 text-xs text-ink lg:px-6"
      >
        Vitrine de design com dados de demonstração. Nenhum atendimento real é exibido ou alterado.
      </p>
      <CentralAtendimento
        conversations={conversations}
        detail={detail}
        onSelect={(id) => {
          if (id === demoDetail.summary.id) setTab('chat');
        }}
        onTakeOver={() => setControl('human')}
        onReturnToAi={() => setControl('ai')}
        mobileTab={tab}
        onMobileTabChange={setTab}
        now={DEMO_NOW}
      />
    </div>
  );
}
