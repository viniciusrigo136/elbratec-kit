# Implantação (homologação e produção)

> **Produção somente com aprovação expressa** (CLAUDE.md) e depois do go/no-go assinado (`docs/GO_NO_GO.md`).
> Nenhum segredo entra no repositório, na imagem ou no navegador. Valores de exemplo: `.env.example`, `deploy/hml.env.example`.

## 1. Peças e onde cada uma roda

| Peça                                             | Onde                                                                     | Como chega lá                                           |
| ------------------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------- |
| Banco, Auth, Storage, filas (pgmq)               | Projeto Supabase gerenciado (um para homologação, outro para produção)   | `supabase db push` pelo workflow **Implantar (manual)** |
| Edge Functions `whatsapp-webhook`, `invite-user` | Mesmo projeto Supabase                                                   | `supabase functions deploy` no workflow                 |
| Web (SPA estática)                               | Hospedagem estática com HTTPS (D-26)                                     | artefato `web-<ambiente>-<sha>` do workflow             |
| Worker                                           | Contêiner (`deploy/worker.Dockerfile`) em VM/serviço de contêiner (D-26) | imagem `ghcr.io/<repo>/worker:<sha>` do workflow        |
| ClamAV                                           | Contêiner `clamav/clamav:1.4` ao lado do worker, com `freshclam` (D-20)  | `deploy/docker-compose.hml.yml`                         |

## 2. Projeto Supabase (uma vez por ambiente)

1. Criar o projeto na região mais próxima (São Paulo) e escolher o plano (D-01). Conferir no plano: backups diários e PITR (D-27), ganchos de autenticação (D-19), limites de Storage e Edge Functions.
2. **Auth**: confirmar e-mail ligado; SMTP próprio (remetente Elbratec); MFA TOTP habilitado; URLs de redirecionamento só do domínio do ambiente; ganchos `password_verification_attempt` e `mfa_verification_attempt` apontando para `public.hook_password_verification_attempt` e `public.hook_mfa_verification_attempt` (os mesmos de `supabase/config.toml`).
3. **Roles do worker**: definir senhas fortes para `ai_worker` e `job_worker` (`alter role ... password '...'` pelo SQL editor, valores só no cofre). O seed local usa senhas de desenvolvimento — **o seed nunca é aplicado fora do local**.
4. **Primeira organização e administrador**: criar pelo SQL editor a organização real e o primeiro usuário (convite) com papel `admin`; ele cadastra o autenticador no primeiro acesso. Depois, convidar os demais pela tela Usuários.
5. **Secrets das Edge Functions** (Dashboard → Edge Functions → Secrets): `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` (homologação: app/número de TESTE).
6. **Configurações de negócio** pelas telas (não por SQL): calendário útil e feriados, metas de SLA, alçadas (D-21), cadeia de escalonamento (D-23), políticas de garantia (D-22), formatos de arquivo, papéis com MFA.

## 3. GitHub (uma vez)

- Settings → Environments: criar `homologacao` e `producao`. Em **producao**: _Required reviewers_ (pelo menos duas pessoas da Elbratec) e restringir a branch `main`.
- Em cada ambiente:
  - Secrets: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`.
  - Variables: `SUPABASE_PROJECT_REF`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (chave **pública**).
- O workflow **Implantar (manual)** (`.github/workflows/implantar.yml`) só roda por disparo manual, só a partir da `main`, e produção ainda exige digitar `IMPLANTAR EM PRODUCAO`.

## 4. Worker e ClamAV

1. Copiar `deploy/hml.env.example` para `deploy/hml.env` **no servidor** e preencher (URLs `DATABASE_URL_*` com as senhas dos roles do passo 2.3; chaves de IA só quando contratadas — vazias = "não configurada").
2. `docker compose -f deploy/docker-compose.hml.yml up -d`. O ClamAV leva alguns minutos para baixar as assinaturas oficiais; o worker só sobe depois do `clamd` saudável. Memória: ClamAV ~1–1,5 GB (D-20), worker até 1 GB.
3. Conferir em **Integrações**: Worker "ativa", Antivírus "ativa" (versão do ClamAV), demais conforme contratado. Nada aparece como ativo sem credencial real.
4. O contêiner roda como usuário sem privilégio, sistema de arquivos somente leitura e `/tmp` em memória (testado com PDF real).

## 5. Web

- Publicar o conteúdo do artefato `web-<ambiente>-<sha>` em hospedagem estática com HTTPS e _fallback_ de SPA (todas as rotas servem `index.html`).
- Cabeçalhos recomendados no hospedeiro:
  - `Content-Security-Policy: default-src 'self'; connect-src 'self' https://<projeto>.supabase.co wss://<projeto>.supabase.co; img-src 'self' data: blob: https://<projeto>.supabase.co; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), geolocation=(self), microphone=()`
- A vitrine de design (`/design`) não é incluída no build de produção.

## 6. Roteiro de cada implantação

1. CI verde na `main`.
2. Disparar **Implantar (manual)** → ambiente. Revisar no log a lista de migrações (`db push --dry-run`) antes da etapa que aplica.
3. Atualizar o worker para a imagem do commit (`WORKER_IMAGE=ghcr.io/<repo>/worker:<sha> docker compose ... up -d`).
4. Publicar o artefato web.
5. Smoke test (só leitura, conta de TESTE com MFA):
   ```
   SMOKE_URL=... SMOKE_PUBLISHABLE_KEY=... SMOKE_ORG=... SMOKE_EMAIL=... SMOKE_PASSWORD=... SMOKE_TOTP_SECRET=... node apps/worker/scripts/smoke.mjs
   ```
6. Em homologação: teste de carga (`node apps/worker/scripts/carga-webhook.mjs`, modo webhook, número de TESTE) e revisão automática de segurança (`psql "$DATABASE_URL" -f scripts/ops/revisao-seguranca.sql`, todas as listas vazias exceto o bucket `branding`).

## 7. Migrações

- Só para frente; uma mudança por arquivo; nunca editar migração já aplicada em homologação/produção; nunca destrutiva sem aprovação.
- Rollback = restauração (backup/PITR) ou migração corretiva — ensaiado em `scripts/ops/ensaio-backup.sh` e no runbook `docs/runbooks/rollback-migracao.md`.
