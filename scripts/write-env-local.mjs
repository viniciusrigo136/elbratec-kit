// Gera .env.local para desenvolvimento a partir do Supabase LOCAL.
// VITE_* (navegador): só URL e chave PÚBLICA. Demais linhas: apenas o worker local lê (nunca chegam ao bundle).
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const status = JSON.parse(
  execSync('pnpm exec supabase status -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
);
const dbHost = new URL(status.DB_URL);
writeFileSync(
  '.env.local',
  [
    '# Gerado por `pnpm env:local` — SOMENTE desenvolvimento local. Não commitar.',
    `VITE_SUPABASE_URL=${status.API_URL}`,
    `VITE_SUPABASE_PUBLISHABLE_KEY=${status.PUBLISHABLE_KEY}`,
    'VITE_APP_ENV=development',
    '',
    '# Worker local (role job_worker com senha definida no seed local)',
    `SUPABASE_URL=${status.API_URL}`,
    `SUPABASE_SECRET_KEY=${status.SECRET_KEY}`,
    `DATABASE_URL_JOB_WORKER=postgresql://job_worker:job_worker_local_only@${dbHost.host}/postgres`,
    `DATABASE_URL_AI_WORKER=postgresql://ai_worker:ai_worker_local_only@${dbHost.host}/postgres`,
    '# Antivírus local: bash scripts/clamav-teste.sh (sem clamd os arquivos ficam retidos e a integração aparece com erro)',
    'CLAMAV_HOST=127.0.0.1',
    'CLAMAV_PORT=3310',
    '',
  ].join('\n'),
);
console.log('.env.local criado (web: chave pública; worker: credenciais locais).');
