# Implantação (homologação e produção)

> **Produção somente com aprovação expressa** (CLAUDE.md) e depois do go/no-go assinado (`docs/GO_NO_GO.md`).
> Nenhum segredo entra no repositório, na imagem ou no navegador. Valores de exemplo: `.env.example`, `deploy/hml.env.example`.

## 0. Ambiente publicado (05/12/2026)

| Peça                   | Onde                                                                                                 | Estado                                                                                                                                                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase               | projeto `elbratec-pos-venda` (`lldbenollnnmirwgrurc`, sa-east-1, plano Free), organização `elbratec` | 29 migrações aplicadas (sem seed); revisão de segurança sem achados; Auth: cadastro aberto desligado, MFA TOTP, senha mínima 10, URL do site configurada; funções `invite-user` e `whatsapp-webhook` publicadas (`ALLOWED_ORIGINS` = domínio da Vercel) |
| Web                    | Vercel, time `elbratec`, projeto `elbratec-pos-venda` → https://elbratec-pos-venda.vercel.app        | publicado sem integração com GitHub (build local + `vercel deploy`); CSP e HSTS conferidos em produção                                                                                                                                                  |
| Worker + ClamAV        | —                                                                                                    | **sem servidor**: WhatsApp, IA, PDFs, antivírus, prazos e manutenção não rodam até ele subir (D-26)                                                                                                                                                     |
| Primeiro administrador | —                                                                                                    | pendente                                                                                                                                                                                                                                                |

O outro projeto da organização (`elbratecinsights`) não foi alterado.

## 1. Peças e onde cada uma roda

| Peça                                             | Onde                                                                     | Como chega lá                                           |
| ------------------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------- |
| Banco, Auth, Storage, filas (pgmq)               | Projeto Supabase gerenciado (um para homologação, outro para produção)   | `supabase db push` pelo workflow **Implantar (manual)** |
| Edge Functions `whatsapp-webhook`, `invite-user` | Mesmo projeto Supabase                                                   | `supabase functions deploy` no workflow                 |
| Web (SPA estática)                               | Hospedagem estática com HTTPS (D-26)                                     | artefato `web-<ambiente>-<sha>` do workflow             |
| Worker                                           | Contêiner (`deploy/worker.Dockerfile`) em VM/serviço de contêiner (D-26) | imagem `ghcr.io/<repo>/worker:<sha>` do workflow        |
| ClamAV                                           | Contêiner `clamav/clamav:1.4` ao lado do worker, com `freshclam` (D-20)  | `deploy/docker-compose.hml.yml`                         |

## 2. Projeto Supabase (uma vez por ambiente)

1. Criar o projeto na região mais próxima (São Paulo). **Plano escolhido: Free** (D-01). No Free: não há backup automático (fazer o dump diário próprio, D-27), o projeto é pausado após uma semana de baixa atividade (restaurável pelo painel; a pausa derruba o atendimento) e os ganchos de autenticação não estão disponíveis (D-19). Conferir os limites vigentes de banco, Storage e Edge Functions na página de preços.
2. **Auth**: confirmar e-mail ligado; SMTP próprio (remetente Elbratec); MFA TOTP habilitado; URLs de redirecionamento só do domínio do ambiente (o da Vercel). Ganchos `password_verification_attempt` e `mfa_verification_attempt`: **não disponíveis no plano Free** (D-19) — as funções já existem no banco e passam a valer se o plano mudar; até lá valem os limites nativos de tentativas do Supabase e o registro dos logins pelo log de auditoria.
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

## 5. Web na Vercel

1. Importar o repositório na Vercel e definir **Root Directory = `apps/web`** (manter ligado "Include files outside the root directory", necessário no monorepo). O `apps/web/vercel.json` já define instalação (pnpm na raiz), build (`turbo` com os pacotes internos), saída `dist`, rotas da SPA e cabeçalhos de segurança.
2. Variáveis de ambiente do projeto (Production e Preview), **só chaves públicas**:
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_ENV=production` (desliga a vitrine `/design`). Nunca colocar `SUPABASE_SECRET_KEY` ou chaves de IA na Vercel — o build falha se um segredo de servidor aparecer no bundle.
3. Cabeçalhos aplicados (`vercel.json`): CSP sem script inline (o tema carrega de `/theme-init.js`) e só com `*.supabase.co` liberado para conexões; HSTS; `nosniff`; `Referrer-Policy`; `Permissions-Policy`; cache imutável em `/assets`. Verificado em navegador: página de entrada sem nenhuma violação de CSP.
4. No Supabase → Auth → URL Configuration: `Site URL` e `Redirect URLs` com o domínio da Vercel (e o domínio próprio, se houver).
5. **Plano da Vercel**: o Hobby é para uso pessoal não comercial; para a Elbratec, Pro (D-26).
6. Previews da Vercel apontam para o mesmo projeto Supabase das variáveis de Preview: use o projeto de **homologação** em Preview, nunca o de produção.

## 6. Roteiro de cada implantação

1. CI verde na `main`.
2. Disparar **Implantar (manual)** → ambiente. Revisar no log a lista de migrações (`db push --dry-run`) antes da etapa que aplica.
3. Atualizar o worker para a imagem do commit (`WORKER_IMAGE=ghcr.io/<repo>/worker:<sha> docker compose ... up -d`).
4. Web: a Vercel publica sozinha a cada push na `main` (Production) — por isso as migrações vão ANTES (passo 2). Em caso de problema, "Instant Rollback" da Vercel volta o site para a versão anterior.
5. Smoke test (só leitura, conta de TESTE com MFA):
   ```
   SMOKE_URL=... SMOKE_PUBLISHABLE_KEY=... SMOKE_ORG=... SMOKE_EMAIL=... SMOKE_PASSWORD=... SMOKE_TOTP_SECRET=... node apps/worker/scripts/smoke.mjs
   ```
6. Em homologação: teste de carga (`node apps/worker/scripts/carga-webhook.mjs`, modo webhook, número de TESTE) e revisão automática de segurança (`psql "$DATABASE_URL" -f scripts/ops/revisao-seguranca.sql`, todas as listas vazias exceto o bucket `branding`).

## 7. Migrações

- Só para frente; uma mudança por arquivo; nunca editar migração já aplicada em homologação/produção; nunca destrutiva sem aprovação.
- Rollback = restauração (backup/PITR) ou migração corretiva — ensaiado em `scripts/ops/ensaio-backup.sh` e no runbook `docs/runbooks/rollback-migracao.md`.
