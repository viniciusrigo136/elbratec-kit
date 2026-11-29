import type {
  ChecklistResult,
  Classification,
  ControlMode,
  Department,
  IdentityLevel,
  MessageAuthor,
  Priority,
  TicketStatus,
} from '@elbratec/shared';
import type { BusbarEvent } from '@/components/ui/Busbar';

/**
 * Modelos de visão da central de atendimento. Na Fase 3 são preenchidos por consultas
 * ao Supabase (conversations, messages, tickets, checklist_runs, attachments, diagnoses)
 * sempre sob RLS. Os componentes não conhecem a origem dos dados.
 */
export type Channel = 'whatsapp' | 'portal';

export interface ConversationSummary {
  id: string;
  contactName: string;
  organizationName?: string;
  channel: Channel;
  lastMessage: string;
  lastAt: string;
  unread: number;
  priority: Priority;
  status: TicketStatus;
  controlMode: ControlMode;
  /** Nome do atendente quando controlMode = 'human'. */
  controlOwner?: string;
  protocol?: string;
  department: Department;
  riskFlag?: boolean;
}

export interface ChatMedia {
  id: string;
  kind: 'image' | 'document' | 'audio' | 'video';
  label: string;
}

export interface ChatMessage {
  id: string;
  author: MessageAuthor;
  authorName?: string;
  body: string;
  at: string;
  media?: ChatMedia[];
  /** Nota interna da equipe: nunca enviada ao cliente. */
  internal?: boolean;
  delivery?: 'queued' | 'sent' | 'delivered' | 'read' | 'failed';
  /** Motivo da falha de envio (ex.: "WhatsApp não configurado"), sempre visível para a equipe. */
  error?: string;
  /** Tipo de mídia recebida sem arquivo disponível ainda (download/análise na Fase 4). */
  mediaType?: string;
}

export interface ChecklistStepView {
  code: string;
  title: string;
  result?: ChecklistResult;
  current?: boolean;
}

export interface EvidenceView {
  id: string;
  label: string;
  type: string;
  /** Ausente quando o arquivo ainda não foi analisado. */
  legibility?: 'legivel' | 'parcial' | 'ilegivel';
  note?: string;
}

export interface HypothesisView {
  text: string;
  confidence: 'baixa' | 'media' | 'alta';
  favor: string[];
  against: string[];
}

export interface DeadlineView {
  label: string;
  dueAt: string;
  kind: 'interno' | 'legal';
}

export interface ConversationDetail {
  summary: ConversationSummary;
  phoneMasked: string;
  /** Janela de 24 h do WhatsApp para mensagem livre (ISO). */
  windowExpiresAt?: string;
  needsHuman?: boolean;
  identityLevel: IdentityLevel;
  /** Ausente enquanto o contato não foi identificado/vinculado a um cliente. */
  customer?: { name: string; kind: 'pf' | 'pj'; city: string };
  equipment?: {
    model: string;
    family: string;
    serial: string;
    firmware?: string;
    ocppId?: string;
    installedAt?: string;
  };
  ticket?: {
    protocol: string;
    status: TicketStatus;
    priority: Priority;
    classification: Classification;
    firstManifestationAt: string;
    deadlines: DeadlineView[];
  };
  timeline: BusbarEvent[];
  checklist?: { code: string; title: string; version: number; steps: ChecklistStepView[] };
  evidence: EvidenceView[];
  diagnosis?: {
    summary: string;
    hypotheses: HypothesisView[];
    preliminary?: boolean;
    byAi?: boolean;
  };
  messages: ChatMessage[];
  aiSuggestion?: string;
}
