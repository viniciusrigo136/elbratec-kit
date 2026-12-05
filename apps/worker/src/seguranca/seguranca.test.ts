import { describe, expect, it } from 'vitest';
import { compatible, pdfActiveContent, sniffMime } from './filetype';
import { staticChecks } from './scan';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const politica = {
  imagem: { mimes: ['image/jpeg', 'image/png'], max: 1000, ativo: true },
  pdf: { mimes: ['application/pdf'], max: 100000, ativo: true },
};

describe('formato real', () => {
  it('reconhece pelos primeiros bytes', () => {
    expect(sniffMime(PNG)).toBe('image/png');
    expect(sniffMime(Buffer.from('%PDF-1.7\n'))).toBe('application/pdf');
    expect(sniffMime(Buffer.from('MZ\x90\x00'))).toBe('application/x-msdownload');
    expect(sniffMime(Buffer.from('texto simples, ok'))).toBe('text/plain');
  });
  it('executável disfarçado de imagem é suspeito', () => {
    const r = staticChecks(Buffer.from('MZ\x90\x00\x03\x00\x00\x00'), {
      mime: 'image/png',
      politica,
    });
    expect(r.problems.join(' ')).toMatch(/não corresponde/);
  });
  it('PDF com JavaScript ou execução é suspeito', () => {
    expect(
      pdfActiveContent(Buffer.from('%PDF-1.4 /OpenAction << /S /JavaScript /JS (app.alert(1)) >>')),
    ).toContain('PDF com JavaScript');
    expect(pdfActiveContent(Buffer.from('%PDF-1.4 /Launch /F (cmd.exe)'))).toContain(
      'PDF que executa programa (/Launch)',
    );
    expect(pdfActiveContent(Buffer.from('%PDF-1.4 texto normal'))).toEqual([]);
  });
  it('respeita formato e tamanho configurados', () => {
    expect(staticChecks(PNG, { mime: 'image/png', politica }).problems).toEqual([]);
    expect(
      staticChecks(PNG, {
        mime: 'image/png',
        politica: { imagem: { ...politica.imagem, max: 10 } },
      }).problems,
    ).toContain('arquivo maior que o permitido');
    expect(staticChecks(PNG, { mime: 'image/webp', politica }).problems[0]).toMatch(
      /não permitido/,
    );
  });
  it('famílias equivalentes (mp4/m4a, texto/csv) são aceitas', () => {
    expect(compatible('text/csv', 'text/plain')).toBe(true);
    expect(compatible('audio/mp4', 'video/mp4')).toBe(true);
    expect(compatible('image/jpeg', 'image/png')).toBe(false);
  });
});
