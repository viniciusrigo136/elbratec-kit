import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { extractPages } from './extract';
import { chunkPages, detectHeading } from './chunk';
import { detectDiscrepancies, powersIn } from './discrepancies';

// PDF SINTÉTICO de teste (não é manual real). Gerado em memória.
async function syntheticPdf(pages: string[][]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage([595, 842]);
    lines.forEach((l, i) => page.drawText(l, { x: 40, y: 800 - i * 16, size: 11, font }));
  }
  return doc.save();
}

describe('extração de PDF', () => {
  it('preserva a numeração das páginas e marca páginas sem texto', async () => {
    const pdf = await syntheticPdf([
      ['DOCUMENTO DE TESTE', 'Carregador DC 20/30/40 kW'],
      [],
      ['3.1 Configuracao de rede', 'Use DHCP quando disponivel.'],
    ]);
    const pages = await extractPages(pdf);
    expect(pages).toHaveLength(3);
    expect(pages[0]?.content).toContain('20/30/40 kW');
    expect(pages[1]?.has_text).toBe(false);
    expect(pages[2]?.page).toBe(3);
  });
});

describe('divisão em trechos', () => {
  it('reconhece títulos numerados e em maiúsculas', () => {
    expect(detectHeading('3.2 Configuração de rede')).toEqual({
      level: 2,
      title: '3.2 Configuração de rede',
    });
    expect(detectHeading('CÓDIGOS DE ERRO')).toEqual({ level: 1, title: 'CÓDIGOS DE ERRO' });
    expect(detectHeading('Use o cabo correto.')).toBeNull();
  });

  it('não mistura seções e guarda a página de origem', () => {
    const chunks = chunkPages([
      { page: 4, has_text: true, content: '1 Instalação\nFixe a base conforme o projeto.' },
      { page: 5, has_text: true, content: '2 Rede\nConfigure o DNS e o gateway.' },
    ]);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toMatchObject({ page_from: 4, page_to: 4, section_path: ['1 Instalação'] });
    expect(chunks[1]).toMatchObject({ page_from: 5, section_path: ['2 Rede'] });
  });

  it('quebra textos longos com sobreposição e sem perder páginas', () => {
    const long = Array.from(
      { length: 120 },
      (_, i) => `Frase técnica número ${i} sobre o procedimento de teste.`,
    ).join(' ');
    const chunks = chunkPages([{ page: 7, has_text: true, content: `3 Manutenção\n${long}` }], {
      maxChars: 1200,
      overlapChars: 200,
      minChars: 300,
    });
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((c) => c.content.length <= 1300 && c.page_from === 7)).toBe(true);
    const tailOfFirst = chunks[0]!.content.slice(-60);
    expect(chunks[1]!.content).toContain(
      tailOfFirst.slice(tailOfFirst.indexOf(' ') + 1, tailOfFirst.indexOf(' ') + 30),
    );
  });

  it('ignora páginas sem texto', () => {
    expect(chunkPages([{ page: 1, has_text: false, content: '' }])).toEqual([]);
  });
});

describe('divergências documentais (casos da especificação)', () => {
  it('lê listas e faixas de potência', () => {
    expect(powersIn('DC 20/30/40 kW')).toEqual([20, 30, 40]);
    expect(powersIn('manual 7-40kW')).toEqual([7, 40]);
    expect(powersIn('120 – 240 kW e 180 kW')).toEqual([120, 180, 240]);
  });

  it('nome do arquivo 7–40 kW com capa 20/30/40 kW', () => {
    const d = detectDiscrepancies({
      fileName: 'Manual_instalacao_7-40kW.pdf',
      title: 'Manual de instalação DC',
      powerRange: null,
      pages: [
        { page: 1, has_text: true, content: 'MANUAL DE INSTALAÇÃO\nCarregador DC 20/30/40 kW' },
      ],
    });
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({
      field: 'potencia',
      found: '7, 40 kW',
      expected: '20, 30, 40 kW',
      page: 1,
    });
  });

  it('capa 320 kW com lista interna citando 300 kW', () => {
    const d = detectDiscrepancies({
      fileName: 'OM_320kW.pdf',
      title: 'Operação e manutenção 320 kW',
      powerRange: '320 kW',
      pages: [
        { page: 1, has_text: true, content: 'OPERAÇÃO E MANUTENÇÃO\nEstação 320 kW' },
        { page: 3, has_text: true, content: 'Modelos aplicáveis: 300 kW, 320 kW' },
      ],
    });
    expect(d.map((x) => x.field)).toEqual(['modelos_cobertos']);
    expect(d[0]).toMatchObject({ found: '300 kW', page: 3 });
  });

  it('sem potência na capa não gera divergência', () => {
    expect(
      detectDiscrepancies({
        fileName: 'x_40kW.pdf',
        title: 't',
        powerRange: null,
        pages: [{ page: 1, has_text: true, content: 'Guia rápido' }],
      }),
    ).toEqual([]);
  });
});
