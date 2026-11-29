// Falha o build se algum segredo de servidor vazar para o bundle do navegador.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Procura VALORES de segredos (não apenas nomes que bibliotecas citam, como o prefixo "sb_secret_" no supabase-js).
const FORBIDDEN = [
  /sb_secret_[A-Za-z0-9_-]{16,}/, // chave secreta Supabase
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*c2VydmljZV9yb2xl/, // JWT com claim "service_role"
  /SUPABASE_SECRET_KEY/,
  /WHATSAPP_(ACCESS_TOKEN|APP_SECRET)/,
  /(ANTHROPIC|OPENAI|VOYAGE)_API_KEY/,
  /sk-ant-[A-Za-z0-9_-]{16,}/,
  /sk-[A-Za-z0-9]{32,}/,
];

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const offenders = [];
for (const file of walk('dist')) {
  if (!/\.(js|html|css)$/.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  for (const re of FORBIDDEN) if (re.test(text)) offenders.push(`${file}: ${re}`);
}
if (offenders.length) {
  console.error('Segredos de servidor encontrados no bundle web:\n' + offenders.join('\n'));
  process.exit(1);
}
console.log('Bundle verificado: nenhum segredo de servidor encontrado.');
