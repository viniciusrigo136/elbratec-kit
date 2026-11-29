import { describe, expect, it } from 'vitest';
import {
  EVIDENCE_REVIEW_JSON_SCHEMA,
  EvidenceReview,
  extractedFields,
  normalizeReview,
} from './vision';
import { ToolInputs, TOOL_DEFINITIONS } from './tools';

const base: EvidenceReview = {
  tipo_evidencia: 'etiqueta',
  legibilidade: 'legivel',
  campos_extraidos: {
    modelo: 'ACU7X',
    serie: 'SN123',
    firmware: null,
    potencia: null,
    codigo_erro: null,
    leds_display: null,
    status_conexao: null,
  },
  incertezas: [],
  riscos_visiveis: [],
  contem_credencial: false,
  compativel_com_cadastro: true,
  divergencias: [],
  confianca: 'alta',
  pedido_complemento: null,
};

describe('análise de evidência', () => {
  it('CA-04: ilegível nunca leva campos e sempre pede foto específica', () => {
    const r = normalizeReview({ ...base, legibilidade: 'ilegivel' });
    expect(extractedFields(r)).toEqual({});
    expect(r.pedido_complemento).toMatch(/nova foto/);
    expect(r.compativel_com_cadastro).toBeNull();
  });
  it('guarda só os campos lidos', () => {
    expect(extractedFields(normalizeReview(base))).toEqual({ modelo: 'ACU7X', serie: 'SN123' });
  });
  it('schema JSON cobre todos os campos do zod', () => {
    expect([...EVIDENCE_REVIEW_JSON_SCHEMA.required].sort()).toEqual(
      Object.keys(EvidenceReview.shape).sort(),
    );
  });
});

describe('ferramentas da Fase 4', () => {
  it('toda ferramenta definida tem validação e vice-versa', () => {
    expect(TOOL_DEFINITIONS.map((t) => t.name).sort()).toEqual(Object.keys(ToolInputs).sort());
  });
  it('IA não pede evidência de profissional nem registra defeito confirmado', () => {
    expect(
      ToolInputs.solicitar_evidencia.safeParse({ tipo: 'foto_interna', motivo: 'ver placa' })
        .success,
    ).toBe(false);
    expect(
      ToolInputs.salvar_diagnostico_preliminar.safeParse({
        categoria: 'defeito_confirmado',
        resumo: 'placa queimada',
        hipoteses: [],
        proximo_passo: '',
      }).success,
    ).toBe(false);
  });
});
