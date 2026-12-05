import { useRef, useState } from 'react';
import { Download, FileText, Paperclip, ShieldAlert, ShieldQuestion } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { FormError } from '@/components/ui/Page';
import { db, useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { useAttachments, useTicketInvalidation } from './queries';

const VISIBILITY = {
  interno: 'Equipe',
  cliente: 'Equipe e cliente',
  restrito: 'Restrito',
} as const;

const SCAN_LABEL: Record<string, string> = {
  quarentena: 'Em quarentena: aguardando antivírus',
  nao_verificado: 'Ainda não verificado por antivírus',
  infectado: 'Bloqueado: ameaça detectada',
  suspeito: 'Bloqueado: arquivo suspeito',
  erro: 'Falha na verificação: retido',
};

function size(bytes: number) {
  return bytes > 1_048_576
    ? `${(bytes / 1_048_576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Upload privado: registra o anexo no banco (caminho definido pelo servidor), envia ao Storage e confirma. */
export function Attachments({ ticketId }: { ticketId: string }) {
  const { can } = useOrg();
  const list = useAttachments(ticketId);
  const invalidate = useTicketInvalidation(ticketId);
  const input = useRef<HTMLInputElement>(null);
  const [visibility, setVisibility] = useState<'interno' | 'cliente'>('interno');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const { data, error: regErr } = await db().rpc('attachment_register', {
        p_ticket: ticketId,
        p_file_name: file.name,
        p_mime_type: file.type || 'application/octet-stream',
        p_size_bytes: file.size,
        p_visibility: visibility,
      });
      if (regErr) throw regErr;
      const row = data?.[0];
      if (!row) throw new Error('ELB_NOT_FOUND');
      const { error: upErr } = await db()
        .storage.from(row.bucket)
        .upload(row.storage_path, file, { contentType: file.type, upsert: false });
      await db().rpc('attachment_confirm', { p_attachment: row.attachment_id, p_ok: !upErr });
      if (upErr) throw upErr;
      await invalidate();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  async function download(bucket: string, path: string, name: string) {
    const { data, error: urlErr } = await db()
      .storage.from(bucket)
      .createSignedUrl(path, 300, { download: name });
    if (urlErr || !data) return setError(urlErr);
    window.location.assign(data.signedUrl);
  }

  return (
    <div className="flex flex-col gap-3">
      <FormError error={error} />
      {can('ticket.write') ? (
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-sm">
            <span className="sr-only">Quem pode ver</span>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'interno' | 'cliente')}
              className="h-9 rounded-control border border-line-strong bg-surface px-2 text-sm"
            >
              <option value="interno">Só a equipe</option>
              <option value="cliente">Equipe e cliente</option>
            </select>
          </label>
          <input
            ref={input}
            type="file"
            className="sr-only"
            id={`upload-${ticketId}`}
            accept="image/*,application/pdf,video/mp4,video/quicktime,audio/*,text/plain,text/csv"
            onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
          />
          <Button size="sm" disabled={busy} onClick={() => input.current?.click()}>
            <Paperclip aria-hidden="true" className="size-4" />{' '}
            {busy ? 'Enviando…' : 'Anexar arquivo'}
          </Button>
        </div>
      ) : null}
      {list.data?.length === 0 ? (
        <p className="text-sm text-muted">Nenhum arquivo anexado.</p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {list.data?.map((a) => (
          <li
            key={a.id}
            className="flex items-start gap-3 rounded-control border border-line p-3 text-sm"
          >
            <FileText aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{a.file_name}</p>
              <p className="text-xs text-muted">
                {size(a.size_bytes)}, {VISIBILITY[a.visibility as keyof typeof VISIBILITY]},{' '}
                {formatDateTime(a.created_at)}
              </p>
              {a.scan_status !== 'limpo' ? (
                <p
                  className={`mt-1 inline-flex items-center gap-1 text-xs ${a.scan_status === 'infectado' || a.scan_status === 'suspeito' ? 'text-critical' : 'text-attention'}`}
                >
                  {a.scan_status === 'infectado' || a.scan_status === 'suspeito' ? (
                    <ShieldAlert aria-hidden="true" className="size-3.5" />
                  ) : (
                    <ShieldQuestion aria-hidden="true" className="size-3.5" />
                  )}
                  {SCAN_LABEL[a.scan_status] ?? a.scan_status}
                  {a.analysis_error && a.scan_status !== 'limpo' ? `: ${a.analysis_error}` : ''}
                </p>
              ) : null}
            </div>
            {a.scan_status === 'limpo' ? (
              <Button
                size="sm"
                variant="quiet"
                aria-label={`Baixar ${a.file_name}`}
                onClick={() => download(a.bucket, a.storage_path, a.file_name)}
              >
                <Download aria-hidden="true" className="size-4" />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
