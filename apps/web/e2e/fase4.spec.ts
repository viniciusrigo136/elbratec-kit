import { expect, test, type Page } from '@playwright/test';

// Requer Supabase local com seed, build com .env.local e o worker rodando (gera o PDF).
test.skip(process.env.E2E_SUPABASE !== '1', 'defina E2E_SUPABASE=1 com Supabase e worker rodando');
test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('Elbratec@demo1');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/dashboard$/);
}

test('responsável técnico aprova o POP-ECO-001 (rascunho → em uso)', async ({ page, isMobile }) => {
  test.skip(isMobile, 'curadoria no computador');
  await login(page, 'tecnica@demo.elbratec.local');
  await page.goto('/checklists');
  await page.getByRole('link', { name: 'POP-ECO-001' }).click();
  await expect(
    page.getByRole('heading', { name: 'Diagnóstico de internet e comunicação OCPP' }),
  ).toBeVisible();
  await expect(page.getByText('Se resultado Reprovado, dhcp = failed: vai para P4')).toBeVisible();
  const approve = page.getByRole('button', { name: /Aprovar versão/ });
  if (await approve.isVisible()) await approve.click();
  await expect(page.getByText('Aprovada (em uso)').first()).toBeVisible();
});

test('checklist no protocolo: DHCP falhou → P4; espera após reinício; diagnóstico e relatório PDF', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'execução técnica no computador');
  test.setTimeout(90_000);
  await login(page, 'tecnica@demo.elbratec.local');
  await page.goto('/protocolos');
  await page.getByText('Carregador AC aparece offline na plataforma').first().click();
  await page.getByLabel('Iniciar checklist aprovado').selectOption('POP-ECO-001');
  await page.getByRole('button', { name: 'Iniciar', exact: true }).click();

  const record = async (result: string, facts?: string) => {
    await page.getByLabel('Resultado').selectOption({ label: result });
    if (facts) await page.getByLabel('Fatos (opcional)').fill(facts);
    await page.getByRole('button', { name: 'Registrar resultado' }).click();
  };
  await expect(page.getByText('Contexto e segurança').first()).toBeVisible();
  await record('Aprovado');
  await expect(page.getByText('Configurações básicas').first()).toBeVisible();
  await record('Reprovado');
  await expect(page.getByText('Configuração automática (DHCP/Auto)').first()).toBeVisible();
  await record('Reprovado', 'dhcp=failed');
  // CA-05: o motor manda para o teste com notebook
  await expect(page.getByText(/P4\s*Teste com notebook/)).toBeVisible();
  await record('Aprovado');
  await expect(page.getByText(/P5\s*IP manual e DNS/)).toBeVisible();
  await expect(page.getByText(/DNS = gateway padrão/)).toBeVisible();
  await record('Aprovado');
  // CA-07: P3 bloqueia conclusão antes da espera após o reinício
  await page.getByRole('button', { name: 'Registrar reinício agora' }).click();
  await expect(page.getByText(/Reinício registrado em/)).toBeVisible();
  await page.getByLabel('Resultado').selectOption({ label: 'Reprovado' });
  await page.getByRole('button', { name: 'Registrar resultado' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: /Aguarde mais \d+ s após o reinício/ }),
  ).toBeVisible();

  // Pendência de evidência e diagnóstico da equipe
  await page
    .getByLabel('Pedir evidência')
    .selectOption({ label: 'Etiqueta com modelo e número de série' });
  await page.getByLabel('Por quê').fill('Confirmar série do carregador');
  await page.getByRole('button', { name: 'Registrar pendência' }).click();
  // aparece na lista de pendências e no histórico do protocolo
  await expect(
    page
      .locator('li')
      .filter({ hasText: 'Confirmar série do carregador' })
      .filter({ has: page.getByRole('button', { name: 'Cancelar' }) }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Registrar diagnóstico' }).click();
  await page.getByLabel('Categoria').selectOption({ label: 'Rede / OCPP' });
  await page.getByLabel('Resumo').fill('DHCP do carregador falha; rede funciona no notebook.');
  await page.getByLabel('Hipótese principal').fill('Falha de DHCP no firmware');
  await page.getByRole('button', { name: 'Salvar revisão' }).click();
  await expect(page.getByText('Preliminar').first()).toBeVisible();

  // Relatório de triagem: o worker gera o PDF no bucket privado
  await page.getByRole('button', { name: 'Gerar relatório' }).click();
  await expect(page.getByRole('button', { name: 'Baixar PDF' }).first()).toBeVisible({
    timeout: 45_000,
  });
});
