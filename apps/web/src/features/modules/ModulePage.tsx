import type { AppModule } from '@/app/modules';

/**
 * Página de um módulo ainda não entregue: diz o que ele faz e em que fase chega.
 * É substituída pela implementação real na fase indicada (docs/ROADMAP.md).
 */
export function ModulePage({ module }: { module: AppModule }) {
  return (
    <div className="px-4 py-8 lg:px-8">
      <div className="flex max-w-prose flex-col items-start gap-3">
        <module.icon aria-hidden="true" className="size-7 text-brand" strokeWidth={1.75} />
        <h1 className="text-2xl font-semibold">{module.label}</h1>
        <p className="text-muted">{module.description}.</p>
        <p className="mt-2 rounded-control border border-line bg-sunken px-3 py-2 text-sm">
          Este módulo é construído na <strong>Fase {module.phase}</strong> do projeto. A navegação,
          as permissões e a identidade visual já estão prontas para recebê-lo.
        </p>
      </div>
    </div>
  );
}
