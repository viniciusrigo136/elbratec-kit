import { lazy, Suspense } from 'react';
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
import { useSession } from '@/features/auth/session';
import { ModulePage } from '@/features/modules/ModulePage';
import { AtendimentosPage } from '@/features/atendimentos/AtendimentosPage';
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
  if (session.status === 'loading') return <Loading />;
  if (session.status !== 'signed_in') return <Navigate to="/entrar" />;
  return <AppShell />;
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

const moduleRoutes = ALL_MODULES.map((module) =>
  createRoute({
    getParentRoute: () => appRoute,
    path: module.path,
    validateSearch: z.object({ q: z.string().optional() }),
    component:
      module.path === '/atendimentos' ? AtendimentosPage : () => <ModulePage module={module} />,
  }),
);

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
  appRoute.addChildren(moduleRoutes),
  portalRoute.addChildren([portalIndexRoute]),
  designRoute.addChildren([designIndexRoute, designAtendimentosRoute]),
]);

export const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
