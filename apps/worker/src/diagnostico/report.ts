import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Sql } from 'postgres';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Logger } from '../logger';

export const ReportPayload = z.object({ report_id: z.string().uuid() });

/** Converte HTML em PDF. Produção: Chromium via Playwright; ausência = relatório marcado como falha, com motivo. */
export type PdfRenderer = (html: string) => Promise<Uint8Array>;

const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const dt = (v: unknown) =>
  v
    ? new Date(String(v)).toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : '—';

const RESULT: Record<string, string> = {
  aprovado: 'Aprovado',
  reprovado: 'Reprovado',
  pendente: 'Pendente',
  nao_realizado: 'Não realizado',
  nao_aplicavel: 'Não aplicável',
  evidencia_insuficiente: 'Evidência insuficiente',
  inseguro: 'Inseguro (não executado)',
};
const CONF: Record<string, string> = { baixa: 'baixa', media: 'média', alta: 'alta' };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- snapshot jsonb do banco, lido só para exibir (tudo escapado)
type D = Record<string, any>; // snapshot gerado pelo banco (private.report_snapshot); só leitura

/** HTML do relatório de triagem: só dados estruturados do banco, tudo escapado, marcado PRELIMINAR. */
export function renderTriagemHtml(data: D, version: number): string {
  const p = data.protocolo ?? {};
  const rows = (list: unknown[] | undefined, fn: (x: D) => string, vazio: string) =>
    list && list.length
      ? list.map((x) => fn(x as D)).join('')
      : `<tr><td colspan="9" class="muted">${vazio}</td></tr>`;
  const diag = data.diagnostico as D | null;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório de triagem ${esc(p.numero)}</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #111; font-size: 10.5pt; line-height: 1.45; }
  h1 { font-size: 16pt; margin: 0; } h2 { font-size: 11.5pt; margin: 18px 0 6px; border-bottom: 1px solid #ccc; padding-bottom: 3px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #127A4E; padding-bottom: 8px; }
  .stamp { border: 2px solid #b45309; color: #b45309; font-weight: 700; padding: 4px 10px; letter-spacing: .08em; }
  .plate { font-family: 'Courier New', monospace; font-weight: 700; font-size: 12pt; border: 1px solid #111; padding: 2px 6px; display: inline-block; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; } th, td { text-align: left; vertical-align: top; padding: 4px 6px; border-bottom: 1px solid #e5e5e5; }
  th { font-size: 8.5pt; color: #555; text-transform: uppercase; letter-spacing: .03em; }
  dl { display: grid; grid-template-columns: 150px 1fr; gap: 2px 10px; margin: 0; } dt { color: #555; }
  .muted { color: #666; } .note { font-size: 8.5pt; color: #555; margin-top: 18px; border-top: 1px solid #ccc; padding-top: 6px; }
  .hip { border: 1px solid #ddd; padding: 6px 8px; margin: 6px 0; }
</style></head><body>
<div class="top"><div><h1>Relatório de triagem</h1><div class="muted">Elbratec · Central de Pós-Venda · versão ${version}</div>
<div class="plate">${esc(p.numero)}</div></div><div class="stamp">PRELIMINAR</div></div>

<h2>Protocolo</h2><dl>
<dt>Assunto</dt><dd>${esc(p.assunto)}</dd><dt>Status</dt><dd>${esc(p.status)}</dd><dt>Prioridade</dt><dd>${esc(p.prioridade)}</dd>
<dt>Classificação / setor</dt><dd>${esc(p.classificacao)} · ${esc(p.setor)}</dd><dt>Primeira manifestação</dt><dd>${dt(p.primeira_manifestacao)}</dd>
<dt>Descrição</dt><dd>${esc(p.descricao) || '—'}</dd></dl>

<h2>Cliente e equipamento</h2><dl>
<dt>Cliente</dt><dd>${data.cliente ? `${esc(data.cliente.nome)} (${data.cliente.tipo === 'pj' ? 'PJ' : 'PF'}), ${esc(data.cliente.cidade)}/${esc(data.cliente.uf)}` : 'Não vinculado'}</dd>
<dt>Equipamento</dt><dd>${data.equipamento ? `${esc(data.equipamento.modelo)} · série ${esc(data.equipamento.serie)} · firmware ${esc(data.equipamento.firmware) || '—'}` : 'Não vinculado'}</dd></dl>

<h2>Testes realizados</h2><table><tr><th>Checklist</th><th>Item</th><th>Resultado</th><th>Valor</th><th>Observação</th><th>Por</th><th>Quando</th></tr>
${rows(data.testes, (t) => `<tr><td>${esc(t.checklist)} v${esc(t.versao)}</td><td>${esc(t.item)} ${esc(t.titulo)}</td><td>${esc(RESULT[t.resultado] ?? t.resultado)}</td><td>${t.valor != null ? `${esc(t.valor)} ${esc(t.unidade)}` : '—'}</td><td>${esc(t.observacao) || '—'}</td><td>${esc(t.executor)}</td><td>${dt(t.em)}</td></tr>`, 'Nenhum teste registrado.')}
</table>

<h2>Evidências</h2><table><tr><th>Arquivo</th><th>Tipo</th><th>Legibilidade</th><th>Campos lidos</th><th>Análise</th></tr>
${rows(
  data.evidencias,
  (e) =>
    `<tr><td>${esc(e.arquivo)}</td><td>${esc(e.tipo) || '—'}</td><td>${esc(e.legibilidade) || '—'}</td><td>${
      e.campos && Object.keys(e.campos).length
        ? Object.entries(e.campos)
            .map(([k, v]) => `${esc(k)}: ${esc(v)}`)
            .join('<br>')
        : '—'
    }</td><td>${esc(e.analise)}</td></tr>`,
  'Nenhuma evidência enviada.',
)}
</table>

<h2>Pendências</h2><table><tr><th>Evidência</th><th>Motivo</th><th>Desde</th></tr>
${rows(data.pendencias, (x) => `<tr><td>${esc(x.evidencia)}</td><td>${esc(x.motivo)}</td><td>${dt(x.desde)}</td></tr>`, 'Nenhuma pendência aberta.')}
</table>

<h2>Diagnóstico ${diag?.preliminar === false ? '(equipe)' : 'preliminar'}</h2>
${
  diag
    ? `<p><strong>${esc(diag.categoria)}</strong> — ${esc(diag.resumo)}</p>
${(diag.hipoteses ?? [])
  .map(
    (
      h: D,
    ) => `<div class="hip"><strong>${esc(h.hipotese)}</strong> <span class="muted">(confiança ${esc(CONF[h.confianca] ?? h.confianca)})</span>
<div>A favor: ${(h.favor ?? []).map(esc).join('; ') || '—'}</div><div>Contra: ${(h.contra ?? []).map(esc).join('; ') || '—'}</div></div>`,
  )
  .join('')}
<p><strong>Próximo passo sugerido:</strong> ${esc(diag.proximo_passo) || '—'}</p>`
    : '<p class="muted">Sem diagnóstico registrado.</p>'
}

<h2>Prazos</h2><table><tr><th>Marco</th><th>Tipo</th><th>Até</th><th>Cumprido</th></tr>
${rows(data.prazos, (x) => `<tr><td>${esc(x.marco)}</td><td>${esc(x.tipo)}</td><td>${dt(x.ate)}</td><td>${x.cumprido ? dt(x.cumprido) : '—'}</td></tr>`, 'Sem prazos.')}
</table>

<p class="note">Documento PRELIMINAR gerado em ${dt(data.gerado_em)} a partir dos registros do sistema. Hipóteses não são conclusão técnica;
decisões de garantia, reparo ou substituição dependem de parecer de pessoa com alçada. Evidências restritas não são listadas.</p>
</body></html>`;
}

const ITEM_RESULT: Record<string, string> = {
  aprovado: 'Aprovado',
  reprovado: 'Reprovado',
  pendente: 'Pendente',
  nao_aplicavel: 'Não aplicável',
};

/** HTML do relatório de comissionamento: dados estruturados do banco, tudo escapado; pendências destacadas. */
export function renderComissionamentoHtml(data: D, version: number): string {
  const eq = data.equipamento ?? {};
  const pend = (data.itens ?? []).filter(
    (i: D) => i.resultado === 'pendente' || i.resultado === 'reprovado',
  ).length;
  const quals = Object.entries((data.tecnico?.qualificacoes ?? {}) as Record<string, string>)
    .map(([k, v]) => `${esc(k)} (válida até ${esc(v)})`)
    .join(', ');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Comissionamento ${esc(eq.serie)}</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #111; font-size: 10.5pt; line-height: 1.45; }
  h1 { font-size: 16pt; margin: 0; } h2 { font-size: 11.5pt; margin: 18px 0 6px; border-bottom: 1px solid #ccc; padding-bottom: 3px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #127A4E; padding-bottom: 8px; }
  .stamp { border: 2px solid #127A4E; color: #127A4E; font-weight: 700; padding: 4px 10px; }
  .stamp.warn { border-color: #b45309; color: #b45309; }
  .plate { font-family: 'Courier New', monospace; font-weight: 700; font-size: 12pt; border: 1px solid #111; padding: 2px 6px; display: inline-block; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; } th, td { text-align: left; vertical-align: top; padding: 4px 6px; border-bottom: 1px solid #e5e5e5; }
  th { font-size: 8.5pt; color: #555; text-transform: uppercase; letter-spacing: .03em; }
  dl { display: grid; grid-template-columns: 150px 1fr; gap: 2px 10px; margin: 0; } dt { color: #555; }
  .muted { color: #666; } .bad { color: #b42318; font-weight: 600; }
  .note { font-size: 8.5pt; color: #555; margin-top: 18px; border-top: 1px solid #ccc; padding-top: 6px; }
  .sign { margin-top: 28px; display: grid; grid-template-columns: 1fr 1fr; gap: 24px; } .sign div { border-top: 1px solid #111; padding-top: 4px; font-size: 9pt; }
</style></head><body>
<div class="top"><div><h1>Relatório de comissionamento</h1><div class="muted">Elbratec · Central de Pós-Venda · versão ${version}</div>
<div class="plate">${esc(eq.serie)}</div></div>
<div class="stamp ${data.resultado === 'aprovado' ? '' : 'warn'}">${data.resultado === 'aprovado' ? 'APROVADO' : `COM PENDÊNCIAS (${pend})`}</div></div>

<h2>Equipamento e local</h2><dl>
<dt>Modelo</dt><dd>${esc(eq.modelo)} (${esc(eq.familia)})</dd><dt>Número de série</dt><dd>${esc(eq.serie)}</dd>
<dt>Firmware</dt><dd>${esc(eq.firmware) || '—'}</dd><dt>OCPP ID</dt><dd>${esc(eq.ocpp_id) || '—'}</dd>
<dt>Instalado em</dt><dd>${esc(eq.instalado_em) || '—'}</dd>
<dt>Cliente</dt><dd>${data.cliente ? `${esc(data.cliente.nome)}, ${esc(data.cliente.cidade)}/${esc(data.cliente.uf)}` : '—'}</dd>
<dt>Local</dt><dd>${esc(data.local?.endereco) || '—'}</dd><dt>Protocolo</dt><dd>${esc(data.protocolo)}</dd>
<dt>Técnico</dt><dd>${esc(data.tecnico?.nome)}${quals ? ` · ${quals}` : ''}</dd><dt>Realizado em</dt><dd>${dt(data.realizado_em)}</dd></dl>

<h2>Itens verificados</h2><table><tr><th>Item</th><th>Resultado</th><th>Medição</th><th>Evidências</th><th>Observação</th></tr>
${(data.itens ?? [])
  .map(
    (i: D) =>
      `<tr><td>${esc(i.titulo)}</td><td class="${i.resultado === 'aprovado' || i.resultado === 'nao_aplicavel' ? '' : 'bad'}">${esc(ITEM_RESULT[i.resultado] ?? i.resultado)}</td><td>${i.valor != null ? `${esc(i.valor)} ${esc(i.unidade)}` : esc(i.texto) || '—'}</td><td>${esc(i.evidencias)}</td><td>${esc(i.obs) || '—'}</td></tr>`,
  )
  .join('')}
</table>

<div class="sign"><div>Técnico responsável</div><div>Aceite do cliente (registrado no sistema com data, documento parcial e o hash deste PDF)</div></div>
<p class="note">Gerado em ${dt(data.gerado_em)} a partir dos registros do sistema. Item sem evidência consta como pendente, nunca aprovado por omissão.
Valores de referência (torque, tensão) seguem o manual aprovado do modelo. A ausência de comissionamento registrado não implica perda automática de garantia.</p>
</body></html>`;
}

/** Gera o PDF de um relatório pendente e guarda no bucket privado `reports`. */
export async function generateReport(
  deps: { sql: Sql; storage: SupabaseClient; render: PdfRenderer | null; logger: Logger },
  payload: unknown,
) {
  const { sql, storage, render, logger } = deps;
  const { report_id } = ReportPayload.parse(payload);
  const [r] = await sql<
    {
      id: string;
      organization_id: string;
      ticket_id: string;
      version: number;
      status: string;
      data: D;
    }[]
  >`
    select * from jobs_api.report_data(${report_id})`;
  if (!r || r.status !== 'pendente') return;
  if (!render) {
    await sql`select jobs_api.report_done(${report_id}, ${null}, false, 'gerador de PDF indisponível neste servidor (Chromium não encontrado)')`;
    return;
  }
  const kind = r.data.tipo === 'comissionamento' ? 'comissionamento' : 'triagem';
  const pdf = await render(
    kind === 'comissionamento'
      ? renderComissionamentoHtml(r.data, r.version)
      : renderTriagemHtml(r.data, r.version),
  );
  // Hash do arquivo gerado: o aceite do cliente referencia exatamente este PDF
  const sha256 = createHash('sha256').update(pdf).digest('hex');
  const path = `${r.organization_id}/${r.ticket_id}/${kind}-v${r.version}-${report_id.slice(0, 8)}.pdf`;
  const { error } = await storage.storage
    .from('reports')
    .upload(path, pdf, { contentType: 'application/pdf', upsert: true }); // caminho único por relatório: repetir após falha é seguro
  if (error) throw new Error(`upload do relatório falhou: ${error.message}`);
  await sql`select jobs_api.report_done(${report_id}, ${path}, true, ${null}, ${sha256})`;
  logger.info('relatório gerado', { report_id, kind });
}

/** Chromium via Playwright, se disponível no servidor do worker. */
export async function chromiumRenderer(executablePath?: string): Promise<PdfRenderer | null> {
  try {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({
      ...(executablePath ? { executablePath } : {}),
      args: ['--no-sandbox'],
    });
    await browser.close();
    return async (html) => {
      const b = await chromium.launch({
        ...(executablePath ? { executablePath } : {}),
        args: ['--no-sandbox'],
      });
      try {
        const page = await b.newPage();
        // Sem rede: o HTML é autocontido
        await page.route('**/*', (route) =>
          route.request().url().startsWith('data:') ? route.continue() : route.abort(),
        );
        await page.setContent(html, { waitUntil: 'load' });
        return await page.pdf({ format: 'A4', printBackground: true });
      } finally {
        await b.close();
      }
    };
  } catch {
    return null;
  }
}
