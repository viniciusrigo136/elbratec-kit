import { describe, expect, it } from 'vitest';
import { isProtocol, parseProtocol, protocolSegments } from './protocol';

describe('protocolo', () => {
  it('aceita o formato ELB-AAAAMMDD-NNNNNN', () => {
    expect(parseProtocol('ELB-20261129-000001')).toEqual({
      prefix: 'ELB',
      date: '2026-11-29',
      sequence: 1,
    });
  });
  it('normaliza caixa e espaços', () => {
    expect(isProtocol('  elb-20261129-000042 ')).toBe(true);
  });
  it('rejeita formatos inválidos', () => {
    for (const v of [
      'ELB-2026112-000001',
      'XYZ-20261129-000001',
      'ELB-20261329-000001',
      'ELB-20261129-1',
    ]) {
      expect(isProtocol(v)).toBe(false);
    }
  });
  it('segmenta para a plaqueta', () => {
    expect(protocolSegments('RMA-20261129-000007')).toEqual(['RMA', '20261129', '000007']);
  });
});
