import { Outlet } from '@tanstack/react-router';
import { Wordmark } from '@/app/layout/Wordmark';
import { ThemeMenu } from '@/app/layout/ThemeMenu';

/** Portal do cliente: layout próprio, pensado primeiro para o navegador do celular. */
export function PortalLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <header className="flex h-14 items-center justify-between border-b border-line px-4">
        <Wordmark compact />
        <ThemeMenu />
      </header>
      <main id="conteudo" className="mx-auto w-full max-w-xl flex-1 px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}

export function PortalHome() {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold">Portal do cliente</h1>
      <p className="text-muted">
        Aqui você vai acompanhar seus equipamentos e protocolos e enviar fotos e documentos para a
        equipe Elbratec.
      </p>
      <p className="rounded-control border border-line bg-sunken px-3 py-2 text-sm">
        O acesso por código de verificação chega na Fase 3. Enquanto isso, o atendimento continua
        pelo WhatsApp.
      </p>
    </div>
  );
}
