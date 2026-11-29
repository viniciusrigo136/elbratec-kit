import { describe, expect, it } from 'vitest';
import { MockScriptedVision } from '../../../../packages/ai/src/__mocks__/scripted-vision';
import { analysisPlan, MAX_IMAGE_BYTES } from './media';
import { renderTriagemHtml } from './report';

describe('plano de análise de mídia', () => {
  const vision = new MockScriptedVision([]);
  it('imagem com provedor → analisa', () => {
    expect(analysisPlan({ mime: 'image/jpeg', tamanho: 1000 }, vision)).toEqual({
      kind: 'analisar',
    });
  });
  it('sem provedor → não configurado (nada simulado)', () => {
    expect(analysisPlan({ mime: 'image/png', tamanho: 1000 }, null)).toMatchObject({
      status: 'nao_configurado',
    });
  });
  it('áudio e vídeo → não configurado (D-03); PDF e HEIC → humano', () => {
    expect(analysisPlan({ mime: 'audio/ogg', tamanho: 10 }, vision)).toMatchObject({
      status: 'nao_configurado',
    });
    expect(analysisPlan({ mime: 'video/mp4', tamanho: 10 }, vision)).toMatchObject({
      status: 'nao_configurado',
    });
    expect(analysisPlan({ mime: 'application/pdf', tamanho: 10 }, vision)).toMatchObject({
      status: 'nao_suportado',
    });
    expect(analysisPlan({ mime: 'image/heic', tamanho: 10 }, vision)).toMatchObject({
      status: 'nao_suportado',
    });
  });
  it('imagem grande demais → humano', () => {
    expect(
      analysisPlan({ mime: 'image/jpeg', tamanho: MAX_IMAGE_BYTES + 1 }, vision),
    ).toMatchObject({ status: 'nao_suportado' });
  });
});

describe('relatório de triagem', () => {
  it('marca PRELIMINAR e escapa conteúdo (texto do cliente não vira HTML)', () => {
    const html = renderTriagemHtml(
      {
        protocolo: {
          numero: 'ELB-20261129-000001',
          assunto: '<script>alert(1)</script>',
          descricao: 'a & b',
        },
        testes: [
          {
            checklist: 'POP-ECO-001',
            versao: 1,
            item: 'P2',
            titulo: 'DHCP',
            resultado: 'reprovado',
            executor: 'ai',
          },
        ],
        diagnostico: {
          categoria: 'rede_ocpp',
          resumo: 'DHCP',
          hipoteses: [{ hipotese: 'firmware', favor: ['Failed'], contra: [], confianca: 'media' }],
          preliminar: true,
        },
      },
      2,
    );
    expect(html).toContain('PRELIMINAR');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('Reprovado');
    expect(html).toContain('confiança média');
  });
});
