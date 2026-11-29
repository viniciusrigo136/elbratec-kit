import { Fragment, type ReactNode } from 'react';

/**
 * Renderizador mínimo e SEGURO de Markdown (títulos, listas, código, negrito, código em linha).
 * Não usa HTML bruto: todo texto vira nó React, então conteúdo de documentos não injeta marcação.
 */
function inline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|«[^»]+»)/g).filter(Boolean);
  return parts.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**'))
      return <strong key={i}>{inline(p.slice(2, -2))}</strong>;
    if (p.startsWith('`') && p.endsWith('`'))
      return (
        <code key={i} className="rounded-[3px] bg-sunken px-1 text-[0.92em]">
          {p.slice(1, -1)}
        </code>
      );
    if (p.startsWith('«') && p.endsWith('»'))
      return (
        <mark key={i} className="rounded-[2px] bg-attention-tint px-0.5 text-ink">
          {p.slice(1, -1)}
        </mark>
      );
    return <Fragment key={i}>{p}</Fragment>;
  });
}

export function Markdown({ source, className }: { source: string; className?: string }) {
  const lines = source.replace(/\r/g, '').split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.startsWith('```')) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.startsWith('```')) code.push(lines[i++]!);
      out.push(
        <pre key={i} className="tabular overflow-x-auto rounded-control bg-sunken p-3 text-sm">
          {code.join('\n')}
        </pre>,
      );
      i++;
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1]!.length;
      const cls =
        level === 1
          ? 'text-xl font-semibold'
          : level === 2
            ? 'mt-2 text-lg font-semibold'
            : 'font-semibold';
      out.push(
        level === 1 ? (
          <h2 key={i} className={cls}>
            {inline(h[2]!)}
          </h2>
        ) : (
          <h3 key={i} className={cls}>
            {inline(h[2]!)}
          </h3>
        ),
      );
      i++;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      while (
        i < lines.length &&
        (/^\s*[-*]\s+/.test(lines[i]!) || /^\s*\d+\.\s+/.test(lines[i]!))
      ) {
        items.push(lines[i]!.replace(/^\s*([-*]|\d+\.)\s+/, ''));
        i++;
      }
      const List = ordered ? 'ol' : 'ul';
      out.push(
        <List key={i} className={ordered ? 'list-decimal pl-6' : 'list-disc pl-6'}>
          {items.map((t, k) => (
            <li key={k}>{inline(t)}</li>
          ))}
        </List>,
      );
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !/^(#{1,3}\s|```|\s*[-*]\s|\s*\d+\.\s)/.test(lines[i]!)
    )
      para.push(lines[i++]!);
    out.push(<p key={i}>{inline(para.join(' '))}</p>);
  }
  return (
    <div className={className ?? 'flex max-w-prose flex-col gap-3 leading-relaxed'}>{out}</div>
  );
}
