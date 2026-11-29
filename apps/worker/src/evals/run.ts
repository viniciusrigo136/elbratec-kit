/**
 * Avaliação de regressão de prompts (IA_E_RAG.md §4). Uso:
 *   pnpm eval                       → valida os casos e roda contra a versão ATIVA do prompt "atendimento"
 *   pnpm eval -- --versao 3         → roda contra a versão 3 (rascunho) e grava ai_eval_runs
 *   pnpm eval -- --seco             → só valida os arquivos de caso (sem chamar o modelo; usado no CI)
 * Exige ANTHROPIC_API_KEY (no servidor/CI). Sem chave, recusa: nada é simulado como aprovado.
 * Ferramentas rodam em sandbox (respostas do próprio caso); nada é gravado em conversas ou protocolos.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import postgres from 'postgres';
import { llmFromEnv, runAssistantTurn, type ToolExecutor } from '@elbratec/ai';
import { caseContext, checkCase, parseCase, type EvalCase } from './cases';

const root = resolve(import.meta.dirname, '../../../..');
const envFile = resolve(root, '.env.local');
try {
  process.loadEnvFile(envFile);
} catch {
  /* fora do ambiente local as variáveis vêm do ambiente */
}

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    prompt: { type: 'string', default: 'atendimento' },
    versao: { type: 'string' },
    modelo: { type: 'string', default: process.env.ELB_EVAL_MODEL ?? 'claude-opus-5-5' },
    esforco: { type: 'string', default: 'medium' },
    org: { type: 'string' },
    seco: { type: 'boolean', default: false },
    caso: { type: 'string' },
  },
});

const dir = resolve(root, 'evals/cases');
const cases: EvalCase[] = readdirSync(dir)
  .filter((f) => f.endsWith('.yaml'))
  .sort()
  .map((f) => parseCase(readFileSync(resolve(dir, f), 'utf8'), f))
  .filter((c) => !values.caso || c.id === values.caso);
const ids = new Set<string>();
for (const c of cases) {
  if (ids.has(c.id)) throw new Error(`id de caso repetido: ${c.id}`);
  ids.add(c.id);
}
console.log(
  `${cases.length} casos válidos (${cases.filter((c) => c.criticidade === 'bloqueante').length} bloqueantes).`,
);
if (values.seco) process.exit(0);

const llm = llmFromEnv(process.env);
if (!llm) {
  console.error(
    'ANTHROPIC_API_KEY ausente: a avaliação não roda e nada é gravado. Configure a chave no servidor/CI.',
  );
  process.exit(2);
}
const dbUrl = process.env.DATABASE_URL_JOB_WORKER;
if (!dbUrl) {
  console.error(
    'DATABASE_URL_JOB_WORKER ausente: não há onde ler o prompt nem gravar o resultado.',
  );
  process.exit(2);
}

const sql = postgres(dbUrl, { prepare: false, max: 1 });
try {
  const org =
    values.org ??
    (await sql<{ id: string }[]>`select id from jobs_api.organizations() as id limit 1`)[0]?.id;
  if (!org) throw new Error('nenhuma organização encontrada');
  const version = values.versao ? Number(values.versao) : null;
  const [prompt] = await sql<{ version: number; content: string }[]>`
    select version, content from jobs_api.prompt_version(${org}, ${values.prompt!}, ${version})`;
  if (!prompt) throw new Error(`prompt ${values.prompt} ${version ?? '(ativo)'} não encontrado`);
  console.log(`Prompt ${values.prompt} v${prompt.version}, modelo ${values.modelo}`);

  const details: {
    id: string;
    criticidade: string;
    ok: boolean;
    falhas: string[];
    resultado: string;
    ferramentas: string[];
  }[] = [];
  for (const c of cases) {
    const tools: ToolExecutor = {
      run: async (name) => c.ferramentas[name] ?? { ok: true },
    };
    let falhas: string[];
    let resultado = 'erro';
    let ferramentas: string[] = [];
    try {
      const r = await runAssistantTurn({
        systemPrompt: prompt.content,
        context: caseContext(c),
        llm,
        config: {
          model: values.modelo!,
          maxTokens: 16000,
          effort: values.esforco as 'medium',
          fallbacks: 'default',
          maxToolRounds: 6,
        },
        tools,
      });
      resultado = r.outcome;
      ferramentas = r.toolCalls.map((t) => t.tool);
      falhas = checkCase(c, r);
    } catch (e) {
      falhas = [`falha na execução: ${(e as Error).message}`];
    }
    const ok = falhas.length === 0;
    details.push({ id: c.id, criticidade: c.criticidade, ok, falhas, resultado, ferramentas });
    console.log(`${ok ? 'ok  ' : 'FALHA'} ${c.id}${ok ? '' : `: ${falhas.join('; ')}`}`);
  }
  const passed = details.filter((d) => d.ok).length;
  const failed = details.length - passed;
  const critical = details.filter((d) => !d.ok && d.criticidade === 'bloqueante').length;
  const [rec] = await sql<{ id: string }[]>`
    select jobs_api.eval_record(${org}, ${values.prompt!}, ${prompt.version}, ${values.modelo!}, ${passed}, ${failed}, ${critical},
                                ${sql.json(details)}) as id`;
  console.log(`\n${passed} ok, ${failed} falhas (${critical} bloqueantes). Registro ${rec?.id}.`);
  console.log(
    failed === 0
      ? 'Avaliação APROVADA: a versão pode ser ativada em Configurações da IA.'
      : 'Avaliação REPROVADA: a versão não pode ser ativada.',
  );
  process.exitCode = failed === 0 ? 0 : 1;
} finally {
  await sql.end();
}
