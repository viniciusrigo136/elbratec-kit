import { Bot, Cable, Cpu, MessageCircle, Search, Server } from 'lucide-react';
import { Page, PageHeader, Loading, ErrorState } from '@/components/ui/Page';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { useIntegrations } from './queries';
import { QueueHealth } from './QueueHealth';

const KIND: Record<string, { title: string; icon: typeof Bot; what: string; how: string }> = {
  whatsapp: {
    title: 'WhatsApp Business (Meta Cloud API)',
    icon: MessageCircle,
    what: 'Recebe e envia mensagens dos clientes.',
    how: 'Número de homologação, token do sistema e app secret ficam nos segredos do servidor (Edge Function e worker). Nunca neste navegador.',
  },
  ai_text: {
    title: 'Assistente virtual (Claude)',
    icon: Bot,
    what: 'Conduz o atendimento inicial com ferramentas controladas pelo banco.',
    how: 'Chave da API da Anthropic nos segredos do worker. Modelo e parâmetros em Configurações da IA.',
  },
  ai_embeddings: {
    title: 'Busca semântica (embeddings)',
    icon: Search,
    what: 'Vetores para a busca na base técnica. Sem chave, a busca usa só texto.',
    how: 'Chave do provedor de embeddings nos segredos do worker.',
  },
  ai_vision: {
    title: 'Análise de imagens',
    icon: Cpu,
    what: 'Leitura de fotos e evidências (Fase 4).',
    how: 'Configurado na Fase 4.',
  },
  ai_transcription: {
    title: 'Transcrição de áudio',
    icon: Cpu,
    what: 'Áudios do WhatsApp em texto (Fase 4).',
    how: 'Configurado na Fase 4.',
  },
  ocpp: {
    title: 'Rede OCPP',
    icon: Cable,
    what: 'Leitura do estado dos carregadores (somente leitura; comando remoto exige aprovação).',
    how: 'Fase 6.',
  },
  worker: {
    title: 'Worker de processamento',
    icon: Server,
    what: 'Processa filas: documentos, mensagens recebidas, IA e envio.',
    how: 'Processo Node no servidor. Reporta a cada 5 minutos.',
  },
};

const STATUS: Record<string, { label: string; className: string }> = {
  ativa: { label: 'Ativa', className: 'border-brand text-brand' },
  configurada: {
    label: 'Configurada, sem verificação recente',
    className: 'border-line-strong text-ink',
  },
  nao_configurada: { label: 'Não configurada', className: 'border-line text-muted' },
  erro: { label: 'Com erro', className: 'border-critical text-critical' },
  desativada: { label: 'Desativada', className: 'border-line text-muted' },
};

const STALE_MS = 15 * 60_000;

export function IntegracoesPage() {
  const integrations = useIntegrations();
  return (
    <Page>
      <PageHeader
        title="Integrações"
        description="Estado real de cada conexão externa. Credenciais nunca aparecem aqui: ficam nos segredos do servidor."
      />
      {integrations.isLoading ? <Loading /> : null}
      {integrations.error ? (
        <ErrorState error={integrations.error} onRetry={() => integrations.refetch()} />
      ) : null}
      <ul className="mt-6 grid gap-3 md:grid-cols-2">
        {(integrations.data ?? []).map((i) => {
          const meta = KIND[i.kind] ?? { title: i.kind, icon: Cable, what: '', how: '' };
          const stale =
            i.status === 'ativa' &&
            (!i.last_check_at || Date.now() - new Date(i.last_check_at).getTime() > STALE_MS);
          const st = stale
            ? { label: 'Sem sinal recente do worker', className: 'border-attention text-attention' }
            : (STATUS[i.status] ?? STATUS.nao_configurada!);
          const details = i.details as Record<string, unknown>;
          return (
            <li key={i.id} className="flex flex-col gap-3 rounded-panel border border-line p-4">
              <div className="flex items-start gap-3">
                <meta.icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted" />
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold">{meta.title}</h2>
                  <p className="text-sm text-muted">{meta.what}</p>
                </div>
                <span
                  className={cn(
                    'shrink-0 rounded-[4px] border px-1.5 py-0.5 text-xs font-medium',
                    st.className,
                  )}
                >
                  {st.label}
                </span>
              </div>
              <dl className="grid grid-cols-[120px_1fr] gap-x-2 gap-y-1 text-sm">
                {typeof details.model === 'string' ? (
                  <>
                    <dt className="text-muted">Modelo</dt>
                    <dd className="tabular">{details.model}</dd>
                  </>
                ) : null}
                {typeof details.phone_number_id === 'string' ? (
                  <>
                    <dt className="text-muted">Número (id)</dt>
                    <dd className="tabular">{details.phone_number_id}</dd>
                  </>
                ) : null}
                <dt className="text-muted">Última verificação</dt>
                <dd className="tabular">
                  {i.last_check_at ? formatDateTime(i.last_check_at) : 'Nunca verificada'}
                </dd>
              </dl>
              {i.last_error ? (
                <p role="note" className="rounded-control bg-critical-tint px-3 py-2 text-sm">
                  {i.last_error}
                </p>
              ) : null}
              <p className="text-xs text-muted">{meta.how}</p>
            </li>
          );
        })}
      </ul>
      <QueueHealth />
    </Page>
  );
}
