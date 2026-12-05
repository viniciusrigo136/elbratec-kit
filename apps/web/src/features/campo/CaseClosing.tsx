import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { BookPlus, Star } from 'lucide-react';
import { Panel, FormError } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { db, useOrg } from '@/lib/org';

/** Protocolo resolvido: avaliação do cliente (CSAT) e caso → artigo em rascunho (CA-18). */
export function CaseClosing({ ticketId }: { ticketId: string }) {
  const { can } = useOrg();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [rating, setRating] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const data = useQuery({
    queryKey: ['case-closing', ticketId],
    queryFn: async () => {
      const [fb, fc] = await Promise.all([
        db()
          .from('customer_feedback')
          .select('score, comment, channel, created_at')
          .eq('ticket_id', ticketId)
          .maybeSingle(),
        db().from('field_cases').select('article_id').eq('ticket_id', ticketId).maybeSingle(),
      ]);
      if (fb.error) throw fb.error;
      if (fc.error) throw fc.error;
      return { feedback: fb.data, articleId: fc.data?.article_id ?? null };
    },
  });
  const toArticle = useMutation({
    mutationFn: async () => {
      const { data: id, error } = await db().rpc('case_to_article', { p_ticket: ticketId });
      if (error) throw error;
      return id as string;
    },
    onSuccess: (id) => void navigate({ to: '/conhecimento/$articleId', params: { articleId: id } }),
    onError: setError,
  });
  const fb = data.data?.feedback;

  return (
    <Panel title="Encerramento">
      <div className="flex flex-col gap-3 text-sm">
        {fb ? (
          <p>
            <Star aria-hidden="true" className="mr-1 inline size-4 text-brand" />
            Avaliação do cliente: <strong>{fb.score} de 5</strong> ({fb.channel})
            {fb.comment ? ` — “${fb.comment}”` : ''}
          </p>
        ) : can('ticket.write') && !rating ? (
          <Button variant="secondary" onClick={() => setRating(true)}>
            Registrar avaliação do cliente
          </Button>
        ) : (
          !rating && <p className="text-muted">Cliente ainda não avaliou.</p>
        )}
        {rating ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={async (e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setError(null);
              const { error: err } = await db().rpc('feedback_register', {
                p_ticket: ticketId,
                p_score: Number(f.get('score')),
                p_channel: String(f.get('channel')),
                p_comment: String(f.get('comment') ?? '') || undefined,
              });
              if (err) return setError(err);
              setRating(false);
              void qc.invalidateQueries({ queryKey: ['case-closing', ticketId] });
            }}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <SelectField name="score" label="Nota (1 a 5)" defaultValue="5">
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </SelectField>
              <SelectField name="channel" label="Recebida por">
                <option value="telefone">Telefone</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="email">E-mail</option>
              </SelectField>
            </div>
            <TextField name="comment" label="Comentário" />
            <div className="flex gap-2">
              <Button type="submit" size="sm" variant="primary">
                Salvar avaliação
              </Button>
              <Button type="button" size="sm" variant="quiet" onClick={() => setRating(false)}>
                Cancelar
              </Button>
            </div>
          </form>
        ) : null}
        {can('knowledge.write') ? (
          data.data?.articleId ? (
            <Button
              variant="quiet"
              onClick={() =>
                void navigate({
                  to: '/conhecimento/$articleId',
                  params: { articleId: data.data!.articleId! },
                })
              }
            >
              <BookPlus aria-hidden="true" className="size-4" /> Ver artigo deste caso
            </Button>
          ) : (
            <Button
              variant="secondary"
              disabled={toArticle.isPending}
              onClick={() => toArticle.mutate()}
            >
              <BookPlus aria-hidden="true" className="size-4" /> Criar artigo a partir do caso
            </Button>
          )
        ) : null}
        <p className="text-xs text-muted">
          O artigo nasce em rascunho, sem dados do cliente; só vale para a IA e a equipe depois de
          revisado e publicado.
        </p>
        <FormError error={error} />
      </div>
    </Panel>
  );
}
