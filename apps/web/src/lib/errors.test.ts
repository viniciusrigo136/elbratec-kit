import { describe, expect, it } from 'vitest';
import { errorMessage } from './errors';

describe('errorMessage', () => {
  it('traduz códigos ELB do banco', () => {
    expect(errorMessage({ message: 'ELB_INVALID_TRANSITION' })).toMatch(/não é permitida/);
  });
  it('tem mensagem padrão para erros desconhecidos', () => {
    expect(errorMessage(new Error('xyz'))).toMatch(/Não foi possível concluir/);
  });
  it('inclui o detalhe do banco quando ajuda a agir', () => {
    expect(
      errorMessage({ message: 'ELB_PRECONDITION', details: 'aguarde mais 42 s após o reinício' }),
    ).toBe('Ainda não dá para registrar este resultado. Aguarde mais 42 s após o reinício.');
  });
});
