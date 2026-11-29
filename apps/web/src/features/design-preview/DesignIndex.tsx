import { Link } from '@tanstack/react-router';
import { Plate } from '@/components/ui/Plate';
import { PriorityMark } from '@/components/ui/PriorityMark';
import { Button } from '@/components/ui/Button';
import { Busbar } from '@/components/ui/Busbar';
import { brand } from '@elbratec/brand';
import { demoDetail } from './fixtures';

const SWATCHES = [
  ['Verde Elbratec', '--brand'],
  ['Verde da navegação', '--nav-bg'],
  ['Superfície', '--surface'],
  ['Superfície rebaixada', '--surface-sunken'],
  ['Linha', '--line-strong'],
  ['Texto', '--text'],
  ['Texto secundário', '--text-muted'],
  ['Pendência (estado)', '--attention'],
  ['Risco crítico (estado)', '--critical'],
] as const;

/** Guia vivo do design system. Disponível fora de produção. */
export function DesignIndex() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-12 px-4 py-8 lg:px-8">
      <header className="max-w-prose">
        <h1 className="text-3xl font-semibold" style={{ fontStretch: '82%' }}>
          Design system {brand.name}
        </h1>
        <p className="mt-2 text-muted">
          Tokens, componentes e telas de referência. Para trocar a marca, edite
          <code className="mx-1 rounded-[4px] bg-sunken px-1">packages/brand</code>.
        </p>
        <Link
          to="/design/atendimentos"
          className="mt-4 inline-block font-semibold text-brand underline-offset-4 hover:underline"
        >
          Abrir a central de atendimento com dados de demonstração
        </Link>
      </header>

      <section>
        <h2 className="mb-4 text-xl font-semibold">Cores</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {SWATCHES.map(([name, token]) => (
            <li key={token} className="flex items-center gap-3">
              <span
                className="size-10 shrink-0 rounded-control border border-line"
                style={{ background: `var(${token})` }}
              />
              <span className="text-sm">
                {name}
                <span className="block text-xs text-muted">{token}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-xl font-semibold">Tipografia</h2>
        <div className="flex flex-col gap-3">
          <p className="font-display text-3xl font-semibold" style={{ fontStretch: '80%' }}>
            Archivo condensada para títulos e plaquetas
          </p>
          <p className="max-w-prose text-base">
            Atkinson Hyperlegible Next no texto corrido. Foi desenhada para distinguir caracteres
            parecidos, como 0 e O, 1, l e I, o que importa ao ler números de série, códigos de erro
            e endereços IP.
          </p>
          <p className="tabular text-sm text-muted">
            IP 192.168.1.150, série DEMO-AC-0001234, caracteres Il1 e O0
          </p>
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-xl font-semibold">Plaquetas, prioridade e botões</h2>
        <div className="flex flex-wrap items-center gap-4">
          <Plate value="ELB-20261129-000011" label="Protocolo" size="lg" />
          <Plate value="RMA-20261129-000002" label="RMA" />
          <Plate value="DEMO-AC-0001234" label="Série" size="sm" />
        </div>
        <div className="mt-4 flex flex-wrap gap-4">
          <PriorityMark priority="critica" />
          <PriorityMark priority="alta" />
          <PriorityMark priority="normal" />
          <PriorityMark priority="baixa" />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary">Assumir conversa</Button>
          <Button variant="secondary">Solicitar evidência</Button>
          <Button variant="quiet">Cancelar</Button>
          <Button variant="danger">Escalar risco</Button>
          <Button variant="primary" size="lg">
            Enviar foto (celular)
          </Button>
        </div>
      </section>

      <section className="max-w-sm">
        <h2 className="mb-4 text-xl font-semibold">Linha do tempo em barramento</h2>
        <Busbar events={demoDetail.timeline} label="Exemplo de linha do tempo" />
      </section>
    </div>
  );
}
