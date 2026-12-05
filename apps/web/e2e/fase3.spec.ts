import { devices, expect, test, type Browser, type Page } from '@playwright/test';
import { login } from './auth';

// Requer Supabase local com seed, build com .env.local e o worker rodando (pnpm worker:dev).
// Sem chave de IA nem WhatsApp configurados (estado honesto do CI): a conversa vai para humano com aviso.
test.skip(process.env.E2E_SUPABASE !== '1', 'defina E2E_SUPABASE=1 com Supabase e worker rodando');

const marker = `E2E${Date.now()}`;

async function portalPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], baseURL: 'http://localhost:4173' });
  const page = await ctx.newPage();
  await page.goto('/portal');
  await page.getByRole('button', { name: 'Entrar com senha' }).click();
  await page.getByLabel('E-mail').fill('cliente.b@demo.elbratec.local');
  await page.getByLabel('Senha').fill('Elbratec@demo1');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Meus protocolos' })).toBeVisible();
  return page;
}

test('portal → central: cliente escreve, atendente assume e responde, cliente recebe', async ({
  page,
  browser,
  isMobile,
}) => {
  test.skip(isMobile, 'o fluxo abre o portal em contexto de celular próprio');
  test.setTimeout(90_000);

  const portal = await portalPage(browser);
  await portal
    .getByPlaceholder('Escreva sua mensagem')
    .fill(`Bom dia, carregador sem recarga ${marker}`);
  await portal.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(portal.getByText(marker)).toBeVisible();

  await login(page, 'atendente@demo.elbratec.local');
  await page.goto('/atendimentos');
  await page.getByPlaceholder('Nome ou protocolo').fill('Rogério');
  await page
    .getByRole('button', { name: /Rogério Antunes/ })
    .first()
    .click();
  const thread = page.getByRole('region', { name: /Conversa com Rogério Antunes/ }).first();
  await expect(thread.getByText(marker)).toBeVisible();

  // Worker sem IA configurada: aviso interno e conversa sob humano (nada é simulado como ativo)
  await expect(thread.getByText(/Assistente virtual indisponível/).first()).toBeVisible({
    timeout: 30_000,
  });

  // A IA indisponível passa a conversa para humanos: espera esse estado antes de agir
  // (em banco reaproveitado ela pode já estar com este atendente, de uma rodada anterior)
  await expect(
    thread.getByText(/Aguardando um atendente assumir|Atendimento humano: Carlos Lima/),
  ).toBeVisible({ timeout: 30_000 });
  const take = thread.getByRole('button', { name: /^Assumir/ });
  if (await take.isVisible()) await take.click();
  await expect(thread.getByText(/Atendimento humano: Carlos Lima/)).toBeVisible();
  // A IA continua ajudando por dentro: sem chave, o painel diz que as sugestões estão indisponíveis (nada é simulado)
  await expect(thread.getByLabel('Sugestões da IA para o atendente')).toBeVisible();
  await expect(
    thread.getByText(/Sugestões indisponíveis: IA não configurada|Preparando sugestão/),
  ).toBeVisible({ timeout: 20_000 });
  const reply = `Olá Rogério, aqui é o Carlos. Pode enviar uma foto do display? ${marker}`;
  await thread.getByPlaceholder('Escreva para o cliente').fill(reply);
  await thread.getByRole('button', { name: 'Enviar' }).click();
  await expect(thread.getByText(reply)).toBeVisible();

  // Nota interna nunca chega ao cliente
  await thread.getByRole('radio', { name: 'Nota interna' }).click();
  await thread
    .getByPlaceholder('Nota interna, visível só para a equipe')
    .fill(`nota-interna-${marker}`);
  await thread.getByRole('button', { name: 'Registrar' }).click();
  await expect(thread.getByText(`nota-interna-${marker}`)).toBeVisible();

  await portal.reload();
  await expect(portal.getByText(reply)).toBeVisible({ timeout: 20_000 });
  await expect(portal.getByText(`nota-interna-${marker}`)).toHaveCount(0);
  await expect(portal.getByText(/Assistente virtual indisponível/)).toHaveCount(0);

  // Evidência pelo portal: vai para o Storage privado no caminho definido pelo servidor (CA-15)
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  await portal
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: `display-${marker}.png`, mimeType: 'image/png', buffer: png });
  await expect(portal.getByText('Arquivo recebido. A equipe vai analisar.')).toBeVisible();
});

test('integrações mostram o estado real (nada simulado como ativo)', async ({ page }) => {
  await login(page, 'admin@demo.elbratec.local');
  await page.goto('/integracoes');
  const card = page.getByRole('listitem').filter({ hasText: 'Assistente virtual (Claude)' });
  await expect(card.getByText('Não configurada')).toBeVisible();
  await page.goto('/configuracoes/ia');
  await expect(page.getByRole('heading', { name: 'Configurações da IA' })).toBeVisible();
  await expect(page.getByText('claude-opus-5-5').first()).toBeVisible();
});
