import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LazyMotion, MotionConfig } from 'motion/react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { SessionProvider } from '@/features/auth/session';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: true, retry: 1 },
  },
});

const loadMotionFeatures = () => import('./motion-features').then((mod) => mod.default);

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        {/* reducedMotion="user": respeita a preferência de acessibilidade do sistema */}
        <MotionConfig reducedMotion="user">
          <LazyMotion features={loadMotionFeatures} strict>
            <Tooltip.Provider delayDuration={300}>{children}</Tooltip.Provider>
          </LazyMotion>
        </MotionConfig>
      </SessionProvider>
    </QueryClientProvider>
  );
}
