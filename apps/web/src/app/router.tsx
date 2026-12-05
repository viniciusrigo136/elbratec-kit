import { lazy, Suspense, useState } from 'react';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { z } from 'zod';
import { ALL_MODULES } from './modules';
import { AppShell } from './layout/AppShell';
import { LoginPage } from '@/features/auth/LoginPage';
import { needsPassword, useSession } from '@/features/auth/session';
import { SetPasswordPage } from '@/features/auth/SetPasswordPage';
import { ModulePage } from '@/features/modules/ModulePage';
import { AtendimentosPage } from '@/features/atendimentos/AtendimentosPage';
import { ProtocolosPage } from '@/features/protocolos/ProtocolosPage';
import { TicketDetailPage } from '@/features/protocolos/TicketDetailPage';
import { NewTicketPage } from '@/features/protocolos/NewTicketPage';
import { OrgProvider } from '@/lib/org';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { ClientesPage } from '@/features/clientes/ClientesPage';
import { ClienteDetailPage } from '@/features/clientes/ClienteDetailPage';
import { EquipamentosPage } from '@/features/equipamentos/EquipamentosPage';
import { EquipamentoDetailPage } from '@/features/equipamentos/EquipamentoDetailPage';
import { ProdutosPage } from '@/features/produtos/ProdutosPage';
import { UsuariosPage } from '@/features/admin/UsuariosPage';
import { ConfiguracoesPage } from '@/features/admin/ConfiguracoesPage';
import { AuditoriaPage } from '@/features/admin/AuditoriaPage';
import { DocumentosPage } from '@/features/documentos/DocumentosPage';
import { DocumentoDetailPage } from '@/features/documentos/DocumentoDetailPage';
import { ConhecimentoPage } from '@/features/conhecimento/ConhecimentoPage';
import { ArtigoPage } from '@/features/conhecimento/ArtigoPage';
import { AssistentePage } from '@/features/assistente/AssistentePage';
import { IntegracoesPage } from '@/features/integracoes/IntegracoesPage';
import { ConfiguracoesIaPage } from '@/features/ia/ConfiguracoesIaPage';
import { ChecklistsPage } from '@/features/checklists/ChecklistsPage';
import { ChecklistTemplatePage } from '@/features/checklists/ChecklistTemplatePage';
import { ContaSegurancaPage } from '@/features/seguranca/ContaSegurancaPage';
import { SegurancaAdminPage } from '@/features/seguranca/SegurancaAdminPage';
import { AvaliacoesPage } from '@/features/ia/AvaliacoesPage';
import { QualidadePage } from '@/features/ia/QualidadePage';
import {
  AssistenciaPage,
  AutomacoesPage,
  GarantiasPage,
  RmaPage,
  TecnicosPage,
  VisitasPage,
} from '@/features/garantia/pages';
import {
  ComissionamentoDetailPage,
  ComissionamentosPage,
} from '@/features/campo/ComissionamentosPage';
import { ManutencoesPage, PecasPage } from '@/features/campo/ManutencoesPage';
import { RelatoriosPage } from '@/features/campo/RelatoriosPage';
import type { ModulePath } from './modules';

import { PortalHome, PortalLayout } from '@/features/portal/PortalLayout';
import { isDesignPreviewEnabled } from '@/lib/env';

// Vitrine de design: carregada só quando acessada (não entra no pacote principal)
const DesignIndex = lazy(() =>
  import('@/features/design-preview/DesignIndex').then((m) => ({ default: m.DesignIndex })),
);
const AtendimentosPreview = lazy(() =>
  import('@/features/design-preview/AtendimentosPreview').then((m) => ({
    default: m.AtendimentosPreview,
  })),
);

function Loading() {
  return (
    <div role="status" className="p-8 text-sm text-muted">
      Carregando…
    </div>
  );
}

function NotFound() {
  return (
    <div className="px-4 py-10 lg:px-8">
      <h1 className="text-2xl font-semibold">Página não encontrada</h1>
      <p className="mt-2 text-muted">
        O endereço não existe ou foi movido. Use o menu ou a busca (Ctrl K).
      </p>
    </div>
  );
}

function RequireAuth() {
  const session = useSession();
  const [mustSetPassword, setMustSetPassword] = useState(needsPassword);
  if (session.status === 'loading') return <Loading />;
  if (session.status !== 'signed_in') return <Navigate to="/entrar" />;
  // Convite/recuperação: senha primeiro; depois o MFA (OrgProvider) e o sistema
  if (mustSetPassword) return <SetPasswordPage onDone={() => setMustSetPassword(false)} />;
  return (
    <OrgProvider fallback={<Loading />}>
      <AppShell />
    </OrgProvider>
  );
}

const rootRoute = createRootRoute({ component: Outlet, notFoundComponent: NotFound });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/dashboard' });
  },
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/entrar',
  component: LoginPage,
});

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  component: RequireAuth,
});

/** Módulos já implementados; os demais mostram a ModulePage até a sua fase. */
const IMPLEMENTED: Partial<Record<ModulePath, () => React.JSX.Element>> = {
  '/dashboard': DashboardPage,
  '/atendimentos': AtendimentosPage,
  '/protocolos': ProtocolosPage,
  '/clientes': ClientesPage,
  '/equipamentos': EquipamentosPage,
  '/produtos': ProdutosPage,
  '/usuarios': UsuariosPage,
  '/configuracoes': ConfiguracoesPage,
  '/auditoria': AuditoriaPage,
  '/documentos': DocumentosPage,
  '/conhecimento': ConhecimentoPage,
  '/assistente-tecnico': AssistentePage,
  '/integracoes': IntegracoesPage,
  '/configuracoes/ia': ConfiguracoesIaPage,
  '/checklists': ChecklistsPage,
  '/assistencia': AssistenciaPage,
  '/garantias': GarantiasPage,
  '/visitas': VisitasPage,
  '/rma': RmaPage,
  '/tecnicos': TecnicosPage,
  '/automacoes': AutomacoesPage,
  '/comissionamentos': ComissionamentosPage,
  '/manutencoes': ManutencoesPage,
  '/pecas': PecasPage,
  '/relatorios': RelatoriosPage,
};

const moduleRoutes = ALL_MODULES.map((module) =>
  createRoute({
    getParentRoute: () => appRoute,
    path: module.path,
    validateSearch: z.object({ q: z.string().optional() }),
    component: IMPLEMENTED[module.path] ?? (() => <ModulePage module={module} />),
  }),
);

const detailRoutes = [
  createRoute({
    getParentRoute: () => appRoute,
    path: '/comissionamentos/$commissioningId',
    component: ComissionamentoDetailPage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: '/protocolos/novo',
    component: NewTicketPage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: '/protocolos/$ticketId',
    component: TicketDetailPage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: '/clientes/$customerId',
    component: ClienteDetailPage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: '/equipamentos/$equipmentId',
    component: EquipamentoDetailPage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: '/documentos/$documentId',
    component: DocumentoDetailPage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: '/configuracoes/ia/avaliacoes',
    component: AvaliacoesPage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: '/configuracoes/ia/qualidade',
    component: QualidadePage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: '/conta/seguranca',
    component: ContaSegurancaPage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: '/usuarios/seguranca',
    component: SegurancaAdminPage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: '/checklists/$templateId',
    component: ChecklistTemplatePage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: '/conhecimento/novo',
    component: ArtigoPage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: '/conhecimento/$articleId',
    component: ArtigoPage,
  }),
];

const portalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/portal',
  component: PortalLayout,
});
const portalIndexRoute = createRoute({
  getParentRoute: () => portalRoute,
  path: '/',
  component: PortalHome,
});

const designRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/design',
  beforeLoad: () => {
    if (!isDesignPreviewEnabled) throw redirect({ to: '/dashboard' });
  },
  component: AppShell,
});
const designIndexRoute = createRoute({
  getParentRoute: () => designRoute,
  path: '/',
  component: () => (
    <Suspense fallback={<Loading />}>
      <DesignIndex />
    </Suspense>
  ),
});
const designAtendimentosRoute = createRoute({
  getParentRoute: () => designRoute,
  path: '/atendimentos',
  component: () => (
    <Suspense fallback={<Loading />}>
      <AtendimentosPreview />
    </Suspense>
  ),
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  appRoute.addChildren([...moduleRoutes, ...detailRoutes]),
  portalRoute.addChildren([portalIndexRoute]),
  designRoute.addChildren([designIndexRoute, designAtendimentosRoute]),
]);

export const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
