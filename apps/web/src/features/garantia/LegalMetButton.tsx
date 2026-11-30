import { useState } from 'react';
import { ReasonDialog } from '@/components/ui/ReasonDialog';
import { useWarrantyActions } from './queries';

/** Prazo legal cumprido (vício sanado): só registra o cumprimento; as datas nunca mudam. */
export function LegalMetButton({ ticketId, deadlineId }: { ticketId: string; deadlineId: string }) {
  const actions = useWarrantyActions(ticketId);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="ml-2 font-normal text-ink underline underline-offset-4"
        onClick={() => setOpen(true)}
      >
        Marcar cumprido
      </button>
      {open ? (
        <ReasonDialog
          title="Prazo legal cumprido"
          description="Registre como o vício foi sanado. As datas do prazo legal não podem ser alteradas."
          label="Como foi sanado"
          confirmLabel="Registrar cumprimento"
          onConfirm={(reason) => actions.legalMet.mutateAsync({ deadline: deadlineId, reason })}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
