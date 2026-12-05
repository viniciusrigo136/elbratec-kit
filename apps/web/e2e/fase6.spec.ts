import { expect, test } from '@playwright/test';
import { login } from './auth';

// Requer Supabase local com seed e o worker rodando (gera o PDF do comissionamento).
test.skip(process.env.E2E_SUPABASE !== '1', 'defina E2E_SUPABASE=1 com Supabase e worker rodando');
test.describe.configure({ mode: 'serial' });

test('comissionamento: itens, conclusão com pendências, PDF com hash e aceite rastreável', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'execução em campo testada no computador');
  test.setTimeout(120_000);
  await login(page, 'tecnico@demo.elbratec.local');
  await page.goto('/comissionamentos');
  await page.getByRole('button', { name: 'Novo comissionamento' }).click();
  await page.getByLabel('Número de série').fill('DEMO-SPL-0000005');
  await expect(
    page.getByRole('combobox', { name: /^Equipamento/ }).locator('option'),
  ).not.toHaveCount(0);
  await page.getByLabel('Local da instalação').fill('Pátio da demonstração');
  await page.getByRole('button', { name: 'Iniciar' }).click();
  await expect(
    page.getByRole('heading', { name: /Comissionamento — EcoCharge Split/ }),
  ).toBeVisible();
  await expect(page.getByText(/18 item\(ns\) pendente\(s\)/).first()).toBeVisible();

  // Item com foto obrigatória não é aprovado sem evidência
  const etiqueta = page.locator('li').filter({ hasText: 'Etiqueta / número de série conferido' });
  await etiqueta.getByRole('button', { name: 'Registrar' }).click();
  await page.getByRole('combobox', { name: /^Resultado/ }).selectOption('aprovado');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: /evidência vinculada|foto/i }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).first().click();

  // "Não aplicável" com justificativa
  const torque = page.locator('li').filter({ hasText: 'Torque das conexões' });
  await torque.getByRole('button', { name: 'Registrar' }).click();
  await page.getByRole('combobox', { name: /^Resultado/ }).selectOption('nao_aplicavel');
  await page.getByLabel('Observação').fill('Bornes de mola, sem torque especificado no manual');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByText(/17 item\(ns\) pendente\(s\)/).first()).toBeVisible();

  await page.getByLabel('Firmware instalado').fill('1.0.0');
  await page.getByLabel('OCPP ID').fill('CP-SPL-5');
  await page.getByRole('button', { name: 'Concluir e gerar relatório' }).click();
  await expect(page.getByText(/Concluído \(aguardando aceite\)/)).toBeVisible();
  // PDF gerado pelo worker, com hash
  await expect(page.getByRole('button', { name: 'Baixar PDF' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/SHA-256: [0-9a-f]{64}/)).toBeVisible();

  // Aceite: documento completo é recusado; parcial é aceito
  await page.getByLabel('Nome de quem recebe').fill('Maria Cliente');
  await page.getByLabel('Documento (parcial)').fill('123.456.789-09');
  await page.getByRole('button', { name: 'Registrar aceite' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /só parte do documento/ })).toBeVisible();
  await page.getByLabel('Documento (parcial)').fill('***.789-09');
  await page.getByRole('button', { name: 'Registrar aceite' }).click();
  await expect(page.getByRole('heading', { name: 'Aceite do cliente' })).toBeVisible();
  await expect(page.getByText('Maria Cliente')).toBeVisible();
});

test('manutenção: plano sem documento aprovado não é aprovado; peça incompatível é recusada', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'cadastro técnico no computador');
  await login(page, 'tecnica@demo.elbratec.local');
  await page.goto('/manutencoes');
  await page.getByRole('tab', { name: 'Planos' }).click();
  const plan = page.getByRole('row').filter({ hasText: 'Preventiva EcoCharge DC (rascunho)' });
  await expect(plan.getByText('sem documento')).toBeVisible();
  await plan.getByRole('button', { name: 'Aprovar' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: /documento técnico aprovado/ }),
  ).toBeVisible();

  await page.goto('/pecas');
  await page.getByRole('button', { name: 'Registrar troca' }).click();
  await page.getByLabel('Número de série do equipamento').fill('DEMO-DC-0000077');
  await expect(page.getByRole('combobox', { name: /^Equipamento/ }).locator('option')).toHaveCount(
    1,
  );
  await page
    .getByRole('combobox', { name: /^Peça/ })
    .selectOption({ label: 'DEMO-CABO-T2 — Cabo de recarga Tipo 2 (demonstração)' });
  await page.getByLabel('Motivo').fill('Cabo danificado');
  await page.getByRole('button', { name: 'Registrar troca' }).last().click();
  await expect(page.getByRole('alert').filter({ hasText: /compatibilidade/ })).toBeVisible();
  await page
    .getByRole('combobox', { name: /^Peça/ })
    .selectOption({ label: 'DEMO-MOD-POT — Módulo de potência (demonstração)' });
  await page.getByLabel('Motivo').fill('Módulo queimado');
  await page.getByRole('button', { name: 'Registrar troca' }).last().click();
  await expect(page.getByRole('cell', { name: 'Módulo queimado' })).toBeVisible();
});

test('gestor vê os indicadores com a base de cada taxa', async ({ page }) => {
  await login(page, 'gestor@demo.elbratec.local');
  await page.goto('/relatorios');
  await expect(page.getByRole('heading', { name: 'Relatórios' })).toBeVisible();
  await expect(page.getByText('Resolvidos pela IA')).toBeVisible();
  await expect(page.getByText(/encerrados, com confirmação do cliente/)).toBeVisible();
  await expect(page.getByText('CSAT (1 a 5)')).toBeVisible();
  await expect(page.getByText('Falhas pós-manutenção')).toBeVisible();
});
