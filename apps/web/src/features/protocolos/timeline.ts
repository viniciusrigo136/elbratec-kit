import { useMemo } from 'react';
import {
  CLASSIFICATION_LABEL,
  PRIORITY_LABEL,
  TICKET_STATUS_LABEL,
  type Classification,
  type Priority,
  type TicketStatus,
} from '@elbratec/shared';
import type { BusbarEvent } from '@/components/ui/Busbar';
import { useStaffDirectory, useTicketEvents } from './queries';

/** Histórico do protocolo (ticket_events) → eventos do barramento. Usado no protocolo e na central. */
const ACTOR = { human: '', ai: 'IA', system: 'Sistema', customer: 'Cliente' } as const;
export const CHANNEL = {
  whatsapp: 'WhatsApp',
  portal: 'Portal',
  interno: 'Registro interno',
  telefone: 'Telefone',
  email: 'E-mail',
} as const;

type EventRow = NonNullable<ReturnType<typeof useTicketEvents>['data']>[number];

function describe(e: EventRow, names: Map<string, string>): Pick<BusbarEvent, 'title' | 'detail'> {
  const st = (v: string | null) => (v ? (TICKET_STATUS_LABEL[v as TicketStatus] ?? v) : '');
  switch (e.type) {
    case 'aberto':
      return {
        title: 'Protocolo aberto',
        detail: [
          CHANNEL[(e.payload as { channel?: keyof typeof CHANNEL })?.channel ?? 'interno'],
          (e.payload as { priority?: string })?.priority === 'critica'
            ? 'prioridade crítica'
            : null,
        ]
          .filter(Boolean)
          .join(', '),
      };
    case 'status':
      return {
        title: st(e.to_value),
        detail: e.reason
          ? `Saiu de ${st(e.from_value)}. Motivo: ${e.reason}`
          : `Saiu de ${st(e.from_value)}`,
      };
    case 'prioridade':
      return {
        title: `Prioridade ${PRIORITY_LABEL[e.to_value as Priority]?.toLowerCase() ?? e.to_value}`,
        detail: e.reason ? `Motivo: ${e.reason}` : undefined,
      };
    case 'atribuicao':
      return {
        title: e.to_value
          ? `Atribuído a ${names.get(e.to_value) ?? 'membro da equipe'}`
          : 'Devolvido para a fila',
        detail: e.reason ?? undefined,
      };
    case 'nota':
      return { title: 'Anotação interna', detail: e.reason ?? undefined };
    case 'anexo':
      return { title: 'Arquivo anexado', detail: e.to_value ?? undefined };
    case 'classificacao':
      return {
        title: `Classificação ${CLASSIFICATION_LABEL[e.to_value as Classification] ?? e.to_value}`,
      };
    case 'setor':
      return { title: 'Setor alterado' };
    case 'vinculo':
      return { title: 'Protocolo relacionado' };
    case 'checklist':
      return { title: e.reason ?? 'Checklist', detail: e.to_value ?? undefined };
    case 'evidencia':
      return { title: e.reason ?? 'Evidência', detail: e.to_value ?? undefined };
    case 'diagnostico':
      return { title: e.reason ?? 'Diagnóstico registrado' };
    case 'relatorio':
      return { title: e.reason ?? 'Relatório', detail: e.to_value ?? undefined };
    case 'risco':
      return { title: 'Risco identificado', detail: e.reason ?? undefined };
    default:
      return { title: 'Dados atualizados' };
  }
}

export function useTicketTimeline(ticketId: string) {
  const events = useTicketEvents(ticketId);
  const staff = useStaffDirectory();
  const names = useMemo(
    () => new Map((staff.data ?? []).map((s) => [s.profile_id, s.full_name])),
    [staff.data],
  );
  const timeline = useMemo<BusbarEvent[]>(() => {
    const list = events.data ?? [];
    return list.map((e, i) => ({
      id: String(e.id),
      ...describe(e, names),
      at: e.occurred_at,
      actor:
        e.actor_kind === 'human'
          ? (e.actor?.full_name ?? undefined)
          : ACTOR[e.actor_kind as keyof typeof ACTOR],
      state:
        e.type === 'risco' ||
        (e.type === 'prioridade' && e.to_value === 'critica') ||
        (e.type === 'aberto' && (e.payload as { priority?: string })?.priority === 'critica')
          ? 'critical'
          : i === list.length - 1
            ? 'current'
            : 'done',
    }));
  }, [events.data, names]);
  return { timeline, events };
}
