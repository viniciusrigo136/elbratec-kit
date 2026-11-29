import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { Markdown } from './Markdown';

describe('Markdown', () => {
  it('não interpreta HTML vindo do conteúdo', () => {
    const { container } = render(<Markdown source={'<img src=x onerror="alert(1)"> **ok**'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('strong')?.textContent).toBe('ok');
  });
  it('destaca termos encontrados mesmo dentro de negrito', () => {
    const { container } = render(<Markdown source={'**DNS «igual» ao gateway**'} />);
    expect(container.querySelector('strong mark')?.textContent).toBe('igual');
    expect(container.textContent).not.toContain('«');
  });
  it('renderiza títulos, listas e código', () => {
    const { container } = render(
      <Markdown source={'## Passo 1\n- a\n- b\n```\nipconfig /all\n```'} />,
    );
    expect(container.querySelector('h3')?.textContent).toBe('Passo 1');
    expect(container.querySelectorAll('li')).toHaveLength(2);
    expect(container.querySelector('pre')?.textContent).toBe('ipconfig /all');
  });
});
