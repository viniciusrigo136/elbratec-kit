import { describe, expect, it } from 'vitest';
import { errorMessage } from './errors';

describe('errorMessage', () => {
  it('traduz códigos ELB do banco', () => {
    expect(errorMessage({ message: 'ELB_INVALID_TRANSITION' })).toMatch(/não é permitida/);
  });
  it('tem mensagem padrão para erros desconhecidos', () => {
    expect(errorMessage(new Error('xyz'))).toMatch(/Não foi possível concluir/);
  });
});
