import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { db, useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';

/** Melhorias aprovadas na avaliação da IA que aguardam alguém aplicar (nova versão de prompt ou de checklist). */
export function ApprovedImprovements({
  kind,
  templateId,
}: {
  kind: 'alteracao_prompt' | 'atualizacao_procedimento';
  templateId?: string;
}) {
  const { orgId } = useOrg();
  const list = useQuery({
    queryKey: ['approved-improvements', orgId, kind, templateId],
    queryFn: async () => {
      let q = db()
        .from('ai_improvements')
        .select('id, title, content, decided_at, decision_note')
        .eq('organization_id', orgId)
        .eq('kind', kind)
        .eq('status', 'aprovada')
        .order('decided_at', { ascending: false });
      if (templateId) q = q.contains('target', { checklist_template_id: templateId });
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
  if (!list.data?.length) return null;
  return (
    <section className="rounded-panel border border-attention bg-attention-tint p-3 text-sm">
      <p className="font-semibold">
        {kind === 'alteracao_prompt'
          ? 'Alterações de prompt aprovadas na avaliação da IA'
          : 'Atualizações aprovadas para este procedimento'}
      </p>
      <p className="text-xs text-muted">
        Aplique criando uma nova versão (que passa pela avaliação/aprovação de sempre) e marque como
        aplicada em{' '}
        <Link to="/configuracoes/ia/avaliacoes" className="underline">
          Avaliação das respostas
        </Link>
        .
      </p>
      <ul className="mt-2 flex flex-col gap-2">
        {list.data.map((i) => (
          <li key={i.id}>
            <strong>{i.title}</strong>{' '}
            <span className="text-xs text-muted">
              ({i.decided_at ? formatDateTime(i.decided_at) : ''})
            </span>
            <p className="whitespace-pre-wrap">{i.content}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
