import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Plate } from './Plate';

describe('Plate', () => {
  it('expõe o número completo para leitores de tela', () => {
    render(<Plate value="ELB-20261129-000001" label="Protocolo" />);
    expect(screen.getByLabelText('Protocolo ELB-20261129-000001')).toBeInTheDocument();
  });
  it('separa os segmentos do protocolo', () => {
    const { container } = render(<Plate value="ELB-20261129-000001" label="Protocolo" />);
    const segs = [...container.querySelectorAll('[aria-hidden="true"]')].map((n) => n.textContent);
    expect(segs).toEqual(['ELB', '20261129', '000001']);
  });
});
