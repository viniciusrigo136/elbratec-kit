import { describe, expect, it } from 'vitest';
import { formatBrPhone, maskPhone, normalizeBrPhone } from './phone';

describe('telefone', () => {
  it.each([
    ['(11) 91234-5678', '+5511912345678'],
    ['+55 11 91234-5678', '+5511912345678'],
    ['5511912345678', '+5511912345678'],
    ['011 91234-5678', '+5511912345678'],
    ['(48) 3333-4444', '+554833334444'],
  ])('normaliza %s', (input, expected) => {
    expect(normalizeBrPhone(input)).toBe(expected);
  });
  it('rejeita números inválidos', () => {
    expect(normalizeBrPhone('123')).toBeNull();
    expect(normalizeBrPhone('(11) 81234-5678')).toBeNull();
  });
  it('mascara para logs', () => {
    expect(maskPhone('+5511912345678')).toBe('+55 11 9****-5678');
  });
  it('formata para exibição', () => {
    expect(formatBrPhone('+5511912345678')).toBe('+55 (11) 91234-5678');
  });
});
