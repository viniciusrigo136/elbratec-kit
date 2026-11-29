// Gera .env.local para desenvolvimento a partir do Supabase LOCAL (somente chaves públicas).
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const status = JSON.parse(
  execSync('pnpm exec supabase status -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
);
writeFileSync(
  '.env.local',
  [
    `VITE_SUPABASE_URL=${status.API_URL}`,
    `VITE_SUPABASE_PUBLISHABLE_KEY=${status.PUBLISHABLE_KEY}`,
    'VITE_APP_ENV=development',
    '',
  ].join('\n'),
);
console.log('.env.local criado com a URL e a chave pública do Supabase local.');
