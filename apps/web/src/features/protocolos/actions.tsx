import { useState, type FormEvent } from 'react';
import {
  PRIORITIES,
  PRIORITY_LABEL,
  TICKET_STATUS_LABEL,
  type Priority,
  type TicketStatus,
} from '@elbratec/shared';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { SelectField, TextAreaField } from '@/components/ui/Field';
import { FormError } from '@/components/ui/Page';
import { db, useOrg } from '@/lib/org';
import { useStaffDirectory, useTicketAction, useTransitions } from './queries';

interface Base {
  ticketId: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export function ChangeStatusDialog({
  ticketId,
  status,
  open,
  onOpenChange,
}: Base & { status: string }) {
  const { can } = useOrg();
  const transitions = useTransitions(status);
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const action = useTicketAction(ticketId, (a: { to: string; reason: string }) =>
    db().rpc('ticket_change_status', {
      p_ticket: ticketId,
      p_to: a.to,
      p_reason: a.reason || undefined,
    }),
  );
  const options = (transitions.data ?? []).filter((t) => can(t.permission_code));
  const chosen = options.find((o) => o.to_status === to);

  async function submit(e: FormEvent) {
    e.preventDefault();
    await action.mutateAsync({ to, reason });
    setTo('');
    setReason('');
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Mudar status"
      description={`Status atual: ${TICKET_STATUS_LABEL[status as TicketStatus] ?? status}. Só aparecem os próximos passos permitidos.`}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <FormError error={action.error} />
        {options.length === 0 && !transitions.isLoading ? (
          <p className="text-sm text-muted">
            Não há mudança de status disponível para o seu perfil a partir daqui.
          </p>
        ) : (
          <SelectField
            label="Novo status"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            required
          >
            <option value="" disabled>
              Escolha
            </option>
            {options.map((o) => (
              <option key={o.to_status} value={o.to_status}>
                {TICKET_STATUS_LABEL[o.to_status as TicketStatus] ?? o.to_status}
              </option>
            ))}
          </SelectField>
        )}
        <TextAreaField
          label="Motivo"
          required={chosen?.requires_reason}
          hint={
            chosen?.requires_reason
              ? 'Obrigatório para esta mudança. Fica no histórico.'
              : 'Opcional. Fica no histórico do protocolo.'
          }
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={!to || action.isPending || (chosen?.requires_reason && !reason.trim())}
          >
            {action.isPending ? 'Salvando…' : 'Mudar status'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function PriorityDialog({
  ticketId,
  priority,
  locked,
  open,
  onOpenChange,
}: Base & { priority: Priority; locked: boolean }) {
  const { can } = useOrg();
  const [value, setValue] = useState<Priority>(priority);
  const [reason, setReason] = useState('');
  const action = useTicketAction(ticketId, (a: { p: Priority; reason: string }) =>
    db().rpc('ticket_set_priority', { p_ticket: ticketId, p_priority: a.p, p_reason: a.reason }),
  );
  const blocked = locked && value !== 'critica' && !can('ticket.priority.unlock');
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Mudar prioridade">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await action.mutateAsync({ p: value, reason });
          setReason('');
          onOpenChange(false);
        }}
        className="flex flex-col gap-4"
      >
        <FormError error={action.error} />
        {locked ? (
          <p className="rounded-control border border-critical bg-critical-tint px-3 py-2 text-sm">
            Prioridade crítica travada por risco. Só quem tem permissão de desbloqueio pode
            rebaixar, sempre com motivo.
          </p>
        ) : null}
        <SelectField
          label="Prioridade"
          value={value}
          onChange={(e) => setValue(e.target.value as Priority)}
        >
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          label="Motivo"
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          hint="Os prazos internos são recalculados para a nova prioridade."
        />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={blocked || value === priority || !reason.trim() || action.isPending}
          >
            Salvar prioridade
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function AssignDialog({
  ticketId,
  current,
  open,
  onOpenChange,
}: Base & { current: string | null }) {
  const staff = useStaffDirectory();
  const [value, setValue] = useState(current ?? '');
  const [reason, setReason] = useState('');
  const action = useTicketAction(ticketId, (a: { who: string | null; reason: string }) =>
    db().rpc('ticket_assign', {
      p_ticket: ticketId,
      p_assignee: a.who as string,
      p_reason: a.reason || undefined,
    }),
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Atribuir responsável">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await action.mutateAsync({ who: value || null, reason });
          onOpenChange(false);
        }}
        className="flex flex-col gap-4"
      >
        <FormError error={action.error} />
        <SelectField label="Responsável" value={value} onChange={(e) => setValue(e.target.value)}>
          <option value="">Ninguém (devolver para a fila)</option>
          {staff.data?.map((s) => (
            <option key={s.profile_id} value={s.profile_id}>
              {s.full_name || 'Sem nome'}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          label="Observação"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={action.isPending || value === (current ?? '')}
          >
            Atribuir
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function NoteForm({ ticketId }: { ticketId: string }) {
  const [text, setText] = useState('');
  const action = useTicketAction(ticketId, (t: string) =>
    db().rpc('ticket_add_note', { p_ticket: ticketId, p_text: t }),
  );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        await action.mutateAsync(text);
        setText('');
      }}
      className="flex flex-col gap-2"
    >
      <FormError error={action.error} />
      <TextAreaField
        label="Anotação interna"
        hint="Visível só para a equipe. Não é enviada ao cliente."
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex justify-end">
        <Button type="submit" disabled={!text.trim() || action.isPending}>
          {action.isPending ? 'Salvando…' : 'Adicionar anotação'}
        </Button>
      </div>
    </form>
  );
}
