import { describe, expect, it } from 'vitest';
import { MockScriptedLlm, text } from './__mocks__/scripted-llm';
import type { Suggestion } from './suggestion';
import { generateSuggestion, SUGGESTION_JSON_SCHEMA } from './suggestion';
import type { ConversationContext } from './orchestrator';

const ctx: ConversationContext = {
  canal: 'whatsapp',
  nivel_identidade: 1,
  nome_exibicao: 'Helena',
  cliente: null,
  protocolo_atual: {
    protocolo: 'ELB-20261130-000001',
    status: 'atendimento_humano',
    prioridade: 'critica',
    assunto: 'Carregador offline',
  },
  mensagens: [
    {
      autor: 'customer',
      tipo: 'text',
      texto: 'O carregador continua offline',
      em: '2026-11-30T10:00:00Z',
    },
  ],
};
const base: Suggestion = {
  resposta_sugerida: 'Entendi. Pode me enviar uma foto da tela do app com o status de conexão?',
  proximas_perguntas: ['O roteador foi trocado?'],
  testes_sugeridos: [{ teste: 'Reiniciar pelo disjuntor e aguardar 90 s', somente_tecnico: false }],
  possiveis_solucoes: ['DHCP com falha: configurar IP manual'],
  documentos: [
    { titulo: 'Manual OCPP AC', pagina: 11 },
    { titulo: 'Documento inventado', pagina: 3 },
  ],
  fotos_necessarias: ['Tela do app'],
  interpretacao_evidencias: '',
  pendencias: [],
  prioridade: { nivel: 'normal', motivo: 'sem risco' },
  diagnostico_preliminar: { categoria: 'rede_ocpp', resumo: 'Provável DHCP', confianca: 'media' },
  encaminhamento: { setor: null, motivo: '' },
};

describe('sugestão ao atendente', () => {
  it('remove documento fora das fontes, mantém crítica e usa saída estruturada', async () => {
    const llm = new MockScriptedLlm([
      { stop_reason: 'end_turn', content: [text(JSON.stringify(base))] },
    ]);
    const r = await generateSuggestion({
      llm,
      config: { model: 'claude-opus-5-5', maxTokens: 4000, effort: 'medium', fallbacks: 'default' },
      systemPrompt: 'x',
      context: ctx,
      sources: [{ fonte: 'Manual OCPP AC', versao: 1, pagina: 11, trecho: 'Redes p.11' }],
    });
    expect(r.suggestion.documentos).toEqual([{ titulo: 'Manual OCPP AC', pagina: 11 }]);
    expect(r.alerts).toContain('documento citado fora das fontes aprovadas foi removido');
    expect(r.suggestion.prioridade.nivel).toBe('critica');
    expect(llm.requests[0]!.outputSchema).toEqual(SUGGESTION_JSON_SCHEMA);
    expect(llm.requests[0]!.tools).toEqual([]);
  });

  it('alerta quando a resposta sugerida promete garantia', async () => {
    const bad = { ...base, resposta_sugerida: 'Pode ficar tranquilo, sua garantia foi aprovada.' };
    const llm = new MockScriptedLlm([
      { stop_reason: 'end_turn', content: [text(JSON.stringify(bad))] },
    ]);
    const r = await generateSuggestion({
      llm,
      config: { model: 'm', maxTokens: 4000, effort: 'medium', fallbacks: null },
      systemPrompt: 'x',
      context: ctx,
      sources: [],
    });
    expect(r.alerts.join(' ')).toMatch(/garantia/);
  });
});
