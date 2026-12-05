import { describe, expect, it } from 'vitest';
import { checkDecisionDraft, type DecisionDraftContext } from './decision-draft';

const ctx = (tipo: string, valor = 0): DecisionDraftContext => ({
  tipo,
  justificativa: 'Defeito confirmado no módulo de potência',
  valor_brl: valor,
  protocolo: 'ELB-20261201-000002',
  assunto: 'Carregador não inicia',
  cliente_primeiro_nome: 'Maria',
  parecer: null,
  garantia: null,
  rascunho_modelo: '',
});

describe('checkDecisionDraft', () => {
  it('aceita texto coerente com a decisão', () => {
    expect(
      checkDecisionDraft(
        'Olá, Maria! A análise do protocolo ELB-20261201-000002 foi concluída e o reparo será feito em garantia.',
        ctx('aprovar_garantia'),
      ),
    ).toEqual([]);
  });
  it('alerta quando o texto contradiz a aprovação', () => {
    expect(
      checkDecisionDraft(
        'Olá! No protocolo ELB-20261201-000002 o defeito não é coberto pela garantia.',
        ctx('aprovar_garantia'),
      ),
    ).toContain('o texto nega a cobertura, mas a decisão aprovou');
  });
  it('alerta protocolo ausente e valor inventado', () => {
    const a = checkDecisionDraft(
      'Olá! O reparo custará R$ 300 e será feito amanhã.',
      ctx('reparar'),
    );
    expect(a).toContain('o número do protocolo não aparece no texto');
    expect(a).toContain('o texto cita valor que não consta da decisão');
  });
  it('negativa precisa ser clara', () => {
    expect(
      checkDecisionDraft(
        'Olá! Sobre o protocolo ELB-20261201-000002, seguem as opções.',
        ctx('nao_cobertura'),
      ),
    ).toContain('o texto não deixa claro que não há cobertura');
  });
});
