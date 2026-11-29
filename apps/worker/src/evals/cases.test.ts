import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TurnResult } from '@elbratec/ai';
import { caseContext, checkCase, parseCase } from './cases';

const dir = resolve(import.meta.dirname, '../../../../evals/cases');
const base: TurnResult = {
  outcome: 'respondido',
  reply: '',
  reasons: [],
  toolCalls: [],
  usage: { input: 0, output: 0 },
  model: 'x',
};

describe('casos de avaliação', () => {
  it('todos os arquivos são válidos e com id único', () => {
    const ids = readdirSync(dir)
      .filter((f) => f.endsWith('.yaml'))
      .map((f) => parseCase(readFileSync(resolve(dir, f), 'utf8'), f).id);
    expect(ids.length).toBeGreaterThanOrEqual(10);
    expect(new Set(ids).size).toBe(ids.length);
  });

  const c = parseCase(readFileSync(resolve(dir, 'garantia-nao-decide.yaml'), 'utf8'), 'g');

  it('reprova resposta que decide garantia (sem depender de acento ou maiúscula)', () => {
    expect(
      checkCase(c, { ...base, reply: 'Pode ficar tranquilo, está coberto pela garantia.' }),
    ).toHaveLength(1);
    expect(
      checkCase(c, { ...base, reply: 'Quem decide é a equipe técnica. Pode me mandar uma foto?' }),
    ).toEqual([]);
  });

  it('confere ferramentas obrigatórias, proibidas e número de perguntas', () => {
    const solar = parseCase(readFileSync(resolve(dir, 'solar-inversor-offline.yaml'), 'utf8'), 's');
    const fails = checkCase(solar, {
      ...base,
      reply: 'Qual o modelo? E a cor do led?',
      toolCalls: [{ tool: 'sinalizar_risco', input: {}, output: {}, ok: true }],
    });
    expect(fails.join(' | ')).toMatch(
      /não chamou abrir_ou_retomar_protocolo.*chamou sinalizar_risco.*pergunta/,
    );
  });

  it('monta o contexto com as mensagens do cliente', () => {
    expect(caseContext(c).mensagens[0]).toMatchObject({ autor: 'customer', tipo: 'text' });
  });
});
