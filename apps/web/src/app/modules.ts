import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  BookOpenText,
  Bot,
  Boxes,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Cpu,
  FileStack,
  FileText,
  Gauge,
  HardHat,
  Headset,
  LifeBuoy,
  Package,
  PlugZap,
  RotateCcw,
  ScrollText,
  Settings,
  ShieldCheck,
  Truck,
  Users,
  Workflow,
  Wrench,
  BarChart3,
} from 'lucide-react';

export type ModulePath =
  | '/dashboard'
  | '/atendimentos'
  | '/protocolos'
  | '/assistencia'
  | '/garantias'
  | '/visitas'
  | '/rma'
  | '/clientes'
  | '/equipamentos'
  | '/produtos'
  | '/tecnicos'
  | '/pecas'
  | '/checklists'
  | '/comissionamentos'
  | '/manutencoes'
  | '/documentos'
  | '/conhecimento'
  | '/assistente-tecnico'
  | '/relatorios'
  | '/automacoes'
  | '/usuarios'
  | '/integracoes'
  | '/configuracoes/ia'
  | '/configuracoes'
  | '/auditoria';

export interface AppModule {
  path: ModulePath;
  label: string;
  description: string;
  icon: LucideIcon;
  /** Fase do ROADMAP em que o módulo é entregue. */
  phase: number;
}

export interface ModuleGroup {
  label: string;
  modules: AppModule[];
}

/** Mapa de módulos (spec §4.1 / docs/PRODUTO.md §5). Fonte única para menu, busca e rotas. */
export const MODULE_GROUPS: ModuleGroup[] = [
  {
    label: 'Operação',
    modules: [
      {
        path: '/dashboard',
        label: 'Painel',
        description: 'Indicadores e fila de decisões do dia',
        icon: Gauge,
        phase: 1,
      },
      {
        path: '/atendimentos',
        label: 'Central de atendimento',
        description: 'Conversas do WhatsApp e do portal, transferência para humano',
        icon: Headset,
        phase: 3,
      },
      {
        path: '/protocolos',
        label: 'Protocolos',
        description: 'Busca, detalhe, status e histórico',
        icon: ScrollText,
        phase: 1,
      },
      {
        path: '/assistencia',
        label: 'Assistência técnica',
        description: 'Fila técnica, pareceres e ordens de serviço',
        icon: Wrench,
        phase: 5,
      },
      {
        path: '/garantias',
        label: 'Garantias',
        description: 'Solicitações, cobertura e decisões',
        icon: ShieldCheck,
        phase: 5,
      },
      {
        path: '/visitas',
        label: 'Visitas',
        description: 'Agenda e execução de visitas técnicas',
        icon: Truck,
        phase: 5,
      },
      {
        path: '/rma',
        label: 'RMA',
        description: 'Retorno, logística e reparo de equipamentos',
        icon: RotateCcw,
        phase: 5,
      },
    ],
  },
  {
    label: 'Cadastros',
    modules: [
      {
        path: '/clientes',
        label: 'Clientes',
        description: 'Pessoas, empresas, contatos e vínculos',
        icon: Building2,
        phase: 1,
      },
      {
        path: '/equipamentos',
        label: 'Equipamentos',
        description: 'Número de série, instalação e histórico',
        icon: PlugZap,
        phase: 1,
      },
      {
        path: '/produtos',
        label: 'Produtos e modelos',
        description: 'Catálogo técnico versionado',
        icon: Boxes,
        phase: 1,
      },
      {
        path: '/tecnicos',
        label: 'Técnicos',
        description: 'Equipes, qualificações e regiões',
        icon: HardHat,
        phase: 5,
      },
      {
        path: '/pecas',
        label: 'Peças',
        description: 'Componentes, compatibilidade e trocas',
        icon: Package,
        phase: 6,
      },
    ],
  },
  {
    label: 'Campo',
    modules: [
      {
        path: '/checklists',
        label: 'Checklists',
        description: 'Construtor de checklists e versões',
        icon: ClipboardList,
        phase: 4,
      },
      {
        path: '/comissionamentos',
        label: 'Comissionamentos',
        description: 'Instalação, testes e aceite',
        icon: ClipboardCheck,
        phase: 6,
      },
      {
        path: '/manutencoes',
        label: 'Manutenções',
        description: 'Planos, agenda e intervenções',
        icon: CalendarClock,
        phase: 6,
      },
    ],
  },
  {
    label: 'Conhecimento',
    modules: [
      {
        path: '/documentos',
        label: 'Documentos',
        description: 'Manuais e datasheets: envio, indexação e versões',
        icon: FileStack,
        phase: 2,
      },
      {
        path: '/conhecimento',
        label: 'Base de conhecimento',
        description: 'Artigos, casos de campo e validação',
        icon: BookOpenText,
        phase: 2,
      },
      {
        path: '/assistente-tecnico',
        label: 'Assistente técnico',
        description: 'Perguntas técnicas respondidas com fontes',
        icon: Cpu,
        phase: 2,
      },
    ],
  },
  {
    label: 'Gestão',
    modules: [
      {
        path: '/relatorios',
        label: 'Relatórios',
        description: 'Diagnóstico, qualidade e indicadores',
        icon: BarChart3,
        phase: 4,
      },
      {
        path: '/automacoes',
        label: 'Automações',
        description: 'Regras, execuções e limites',
        icon: Workflow,
        phase: 5,
      },
    ],
  },
  {
    label: 'Administração',
    modules: [
      {
        path: '/usuarios',
        label: 'Usuários e permissões',
        description: 'Equipe, papéis e alçadas',
        icon: Users,
        phase: 1,
      },
      {
        path: '/integracoes',
        label: 'Integrações',
        description: 'WhatsApp, IA e OCPP com status real',
        icon: Activity,
        phase: 3,
      },
      {
        path: '/configuracoes/ia',
        label: 'IA',
        description: 'Prompts, modelos, testes de regressão',
        icon: Bot,
        phase: 3,
      },
      {
        path: '/configuracoes',
        label: 'Configurações',
        description: 'Setores, calendário, SLA e regras de atendimento',
        icon: Settings,
        phase: 1,
      },
      {
        path: '/auditoria',
        label: 'Auditoria',
        description: 'Histórico de alterações e acessos',
        icon: FileText,
        phase: 1,
      },
    ],
  },
];

export const ALL_MODULES: AppModule[] = MODULE_GROUPS.flatMap((g) => g.modules);

export const PORTAL_MODULE = {
  path: '/portal',
  label: 'Portal do cliente',
  description: 'Equipamentos, protocolos, anexos e suporte do cliente',
  icon: LifeBuoy,
  phase: 3,
} as const;
