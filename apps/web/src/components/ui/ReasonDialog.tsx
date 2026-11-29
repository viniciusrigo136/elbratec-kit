import { useState, type FormEvent } from 'react';
import { Dialog } from './Dialog';
import { Button } from './Button';
import { TextAreaField } from './Field';
import { FormError } from './Page';

/** Pede um motivo obrigatório antes de uma ação que fica registrada no histórico. */
export function ReasonDialog({
  title,
  description,
  label,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  description?: string;
  label: string;
  confirmLabel: string;
  onConfirm: (reason: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={title} description={description}>
      <form
        onSubmit={async (e: FormEvent) => {
          e.preventDefault();
          setPending(true);
          setError(null);
          try {
            await onConfirm(reason.trim());
            onClose();
          } catch (err) {
            setError(err);
          } finally {
            setPending(false);
          }
        }}
        className="flex flex-col gap-4"
      >
        <FormError error={error} />
        <TextAreaField
          label={label}
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          hint="Fica registrado com seu nome e a data."
        />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={!reason.trim() || pending}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
