import { describe, expect, it } from 'vitest';
import { redact } from './logger';

describe('redact', () => {
  it('remove campos sensíveis pelo nome', () => {
    expect(redact({ accessToken: 'abc', senha: '123', ok: 'x' })).toEqual({
      accessToken: '[removido]',
      senha: '[removido]',
      ok: 'x',
    });
  });
  it('remove valores com formato de segredo', () => {
    expect(redact({ msg: 'chave sb_secret_abcdefghijklmnopqrst usada' })).toEqual({
      msg: 'chave [removido] usada',
    });
  });
  it('mascara telefones', () => {
    expect(redact({ de: '+5511912345678' })).toEqual({ de: '+55 11 9****-5678' });
  });
  it('percorre objetos aninhados', () => {
    expect(redact({ a: [{ authorization: 'Bearer x' }] })).toEqual({
      a: [{ authorization: '[removido]' }],
    });
  });
});
