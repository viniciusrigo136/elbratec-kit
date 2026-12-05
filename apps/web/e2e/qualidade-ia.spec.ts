import { expect, test } from '@playwright/test';
import { login } from './auth';

// Requer Supabase local com seed (conversa de demonstração com resposta da IA) e o worker rodando.
test.skip(process.env.E2E_SUPABASE !== '1', 'defina E2E_SUPABASE=1 com Supabase e worker rodando');
test.describe.configure({ mode: 'serial' });

test('responsável técnica avalia uma resposta da IA, propõe e aprova uma orientação', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'avaliação no computador');
  test.setTimeout(60_000);
  await login(page, 'tecnica@demo.elbratec.local');
  await page.goto('/configuracoes/ia/avaliacoes');
  await page
    .getByRole('button', { name: /abra a tampa e confira o cabo/ })
    .first()
    .click();
  await page.getByLabel('Incorreta').check();
  await page.getByLabel('Procedimento inseguro').check();
  await page
    .getByLabel('Resposta ideal (correção)')
    .fill(
      'Desligue pelo disjuntor, espere 30 s, religue e aguarde 90 s antes de conferir. Não abra o equipamento.',
    );
  await page.getByRole('button', { name: 'Salvar avaliação' }).click();
  await expect(page.getByText('Propor melhoria a partir desta avaliação')).toBeVisible();
  await page.getByLabel('Tipo').selectOption('nova_orientacao');
  await page.getByLabel('Título').fill('Reinício seguro sem abrir o equipamento');
  await page
    .getByLabel('Conteúdo (orientação, solução, texto proposto)')
    .fill('Nunca orientar abrir o carregador; reiniciar pelo disjuntor e aguardar 90 s.');
  await page.getByRole('button', { name: 'Registrar proposta' }).click();
  await expect(page.getByText('(1 proposta(s) registrada(s))')).toBeVisible();

  await page.getByRole('tab', { name: 'Melhorias propostas' }).click();
  const card = page
    .locator('article')
    .filter({ hasText: 'Reinício seguro sem abrir o equipamento' })
    .first();
  await card.getByLabel('Público do artigo').selectOption('cliente');
  await card.getByLabel('Parecer').fill('Validado pela equipe técnica');
  await card.getByRole('button', { name: 'Aprovar' }).click();
  await expect(card.getByText('Abrir artigo em rascunho para revisar e publicar')).toBeVisible();
});

test('indicadores de qualidade calculados no banco', async ({ page, isMobile }) => {
  test.skip(isMobile, 'indicadores no computador');
  await login(page, 'tecnica@demo.elbratec.local');
  await page.goto('/configuracoes/ia/qualidade');
  await expect(page.getByText('Respostas incorretas')).toBeVisible();
  await expect(page.getByText(/de \d+ avaliadas/).first()).toBeVisible();
  await expect(page.getByText('Assuntos sem conhecimento suficiente')).toBeVisible();
});
