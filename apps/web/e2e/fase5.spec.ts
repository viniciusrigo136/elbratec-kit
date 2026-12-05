import { expect, test } from '@playwright/test';
import { login } from './auth';

// Requer Supabase local com seed (E2E_SUPABASE=1). Fluxo da Fase 5 em série: garantia → parecer → decisão → OS → visita.
test.skip(process.env.E2E_SUPABASE !== '1', 'defina E2E_SUPABASE=1 com Supabase rodando');
test.describe.configure({ mode: 'serial' });

const TICKET = 'Cheiro de queimado no carregador DC';

test('CA-10/CA-11: solicitação com pendências, parecer assinado, decisão com alçada e rascunho da comunicação', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'decisão técnica no computador');
  test.setTimeout(90_000);
  await login(page, 'tecnica@demo.elbratec.local');
  await page.goto('/protocolos?q=Cheiro de queimado');
  await page.getByText(TICKET).first().click();

  const garantia = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Garantia', exact: true }) });
  const solicitar = page.getByRole('button', { name: 'Solicitar garantia' });
  await expect(
    garantia
      .getByText(/Nenhuma solicitação de garantia|Pendente de informação|Em análise|Coberta/)
      .first(),
  ).toBeVisible();
  if (await solicitar.isVisible()) {
    await solicitar.click();
    await page.getByRole('button', { name: 'Abrir solicitação de garantia' }).click();
  }
  // CA-11: pendências específicas e nenhuma decisão automática
  await expect(garantia.getByText('Pendente de informação').first()).toBeVisible();
  await expect(garantia.getByText('Comprovante de compra (nota fiscal ou pedido)')).toBeVisible();
  await expect(garantia.getByText(/Garantia contratual: pendente de definição/)).toBeVisible();
  await expect(page.getByText('Prazo legal para sanar o vício (30 dias)')).toBeVisible();

  // Parecer assinado (imutável)
  await page.getByRole('button', { name: /Assinar parecer|Nova revisão/ }).click();
  await page.getByLabel('Conclusão').selectOption('defeito_confirmado');
  await page
    .getByLabel('Justificativa técnica')
    .fill('Isolação do módulo de potência comprometida, confirmada por medição.');
  await page.getByLabel('Próxima ação').fill('Substituir o módulo em garantia');
  await page.getByRole('button', { name: 'Assinar parecer', exact: true }).last().click();
  await expect(
    page.getByText('Isolação do módulo de potência comprometida, confirmada por medição.'),
  ).toBeVisible();

  // Alçada: acima do limite da responsável técnica é recusado pelo banco
  await page.getByRole('button', { name: 'Registrar decisão' }).click();
  await page.getByRole('combobox', { name: /^Decisão/ }).selectOption('aprovar_garantia');
  await page.getByLabel('Valor (R$)').fill('8000');
  await page.getByLabel('Justificativa').fill('Defeito confirmado pelo parecer técnico assinado.');
  await page.getByRole('button', { name: 'Registrar decisão' }).last().click();
  await expect(page.getByRole('alert').filter({ hasText: /alçada/i })).toBeVisible();
  await page.getByLabel('Valor (R$)').fill('3200');
  await page.getByRole('button', { name: 'Registrar decisão' }).last().click();
  await expect(garantia.getByText('Coberta').first()).toBeVisible();
  // Comunicação: rascunho para revisão humana (nada enviado sozinho)
  await expect(page.getByText('Comunicação ao cliente').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar ao cliente' })).toBeVisible();

  // Decisão de visita → OS → agendamento com técnico qualificado
  await page.getByRole('button', { name: 'Registrar decisão' }).first().click();
  await page.getByRole('combobox', { name: /^Decisão/ }).selectOption('visita');
  await page.getByLabel('Justificativa').fill('Visita para substituir o módulo de potência.');
  await page.getByRole('button', { name: 'Registrar decisão' }).last().click();
  await page.getByRole('button', { name: 'Abrir OS' }).click();
  await page.getByLabel('O que fazer').fill('Substituir o módulo de potência e testar carga.');
  await page.getByRole('button', { name: 'Abrir ordem de serviço' }).click();
  await expect(page.getByText(/^OS-\d{8}-\d{6}$/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Agendar visita' }).first().click();
  const start = new Date(Date.now() + 2 * 86_400_000);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:00`;
  await page.getByLabel('Início').fill(fmt(start));
  await page.getByLabel('Fim').fill(fmt(new Date(start.getTime() + 2 * 3_600_000)));
  await page.getByLabel('Qualificações adicionais').fill('NR10-SEP');
  await page.getByRole('button', { name: 'Agendar visita' }).last().click();
  await expect(page.getByRole('alert').filter({ hasText: /qualificação vigente/ })).toBeVisible();
  await page.getByLabel('Qualificações adicionais').fill('');
  await page.getByRole('button', { name: 'Agendar visita' }).last().click();
  await expect(page.getByText(/Visita agendada:/).first()).toBeVisible();
});

test('técnico vê a visita, registra chegada e relatório', async ({ page, isMobile }) => {
  test.skip(isMobile, 'segue o fluxo anterior');
  await login(page, 'tecnico@demo.elbratec.local');
  await page.goto('/visitas');
  await page.getByRole('button', { name: 'Registrar chegada' }).first().click();
  await page.getByRole('button', { name: 'Registrar saída e relatório' }).first().click();
  await page
    .getByLabel('Relatório da visita')
    .fill('Módulo de potência substituído, carga testada a 60 kW por 20 minutos.');
  await page.getByRole('button', { name: 'Concluir visita' }).click();
  await page.getByRole('button', { name: 'Ver realizadas' }).click();
  await expect(page.getByText(/Módulo de potência substituído/).first()).toBeVisible();
});

test('gestor vê Decisões de hoje, prazos e automações (lembrete nasce pausado)', async ({
  page,
}) => {
  await login(page, 'gestor@demo.elbratec.local');
  await page.goto('/assistencia');
  await expect(page.getByRole('heading', { name: 'Assistência técnica' })).toBeVisible();
  await expect(page.getByText('Prazos legais vencidos')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Decisões de hoje' })).toBeVisible();
  await page.goto('/automacoes');
  await expect(page.getByText(/Pausada \(Aguardando aprovação do gestor\)/)).toBeVisible();
  await page.goto('/garantias');
  await expect(page.getByRole('heading', { name: 'Garantias' })).toBeVisible();
});
