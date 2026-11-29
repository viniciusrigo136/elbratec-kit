import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LazyMotion, domMax } from 'motion/react';
import { ConversationList } from './ConversationList';
import { demoConversations, DEMO_NOW } from '@/features/design-preview/fixtures';

function setup() {
  const onSelect = vi.fn();
  render(
    <LazyMotion features={domMax}>
      <ConversationList conversations={demoConversations} onSelect={onSelect} now={DEMO_NOW} />
    </LazyMotion>,
  );
  return { onSelect, user: userEvent.setup() };
}

function rowNames() {
  const list = screen.getByRole('list');
  return within(list)
    .getAllByRole('button')
    .map((b) => b.querySelector('.font-semibold')?.textContent);
}

describe('ConversationList', () => {
  it('ordena críticas primeiro e depois por recência', () => {
    setup();
    const names = rowNames();
    expect(names[0]).toBe('Rogério Antunes');
    expect(names[1]).toBe('Eduardo Lins'); // prioridade alta
  });

  it('filtra conversas com humano', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('radio', { name: 'Com humano' }));
    expect(rowNames()).toEqual(['Rogério Antunes', 'Tiago Moura']);
  });

  it('informa quando o filtro não tem resultados', async () => {
    const { user } = setup();
    await user.type(screen.getByPlaceholderText('Nome ou protocolo'), 'inexistente');
    expect(await screen.findByText('Nenhuma conversa neste filtro.')).toBeInTheDocument();
  });

  it('seleciona a conversa ao clicar', async () => {
    const { user, onSelect } = setup();
    await user.click(screen.getByRole('button', { name: /Marina Duarte/ }));
    expect(onSelect).toHaveBeenCalledWith('c-offline');
  });
});
