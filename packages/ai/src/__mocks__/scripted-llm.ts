import type Anthropic from '@anthropic-ai/sdk';
import type { LlmClient, LlmConfig, LlmRequest } from '../llm';

/** MOCK DE TESTE: devolve respostas roteirizadas, na ordem. Nunca usado fora dos testes. */
export class MockScriptedLlm implements LlmClient {
  readonly provider = 'mock-teste';
  readonly requests: LlmRequest[] = [];
  constructor(private readonly script: Partial<Anthropic.Beta.BetaMessage>[]) {}

  async create(req: LlmRequest, _cfg: LlmConfig) {
    this.requests.push(structuredClone(req));
    const next = this.script.shift();
    if (!next) throw new Error('roteiro do mock acabou');
    return {
      id: 'msg_mock',
      type: 'message',
      role: 'assistant',
      model: 'modelo-mock',
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 5 },
      content: [],
      ...next,
    } as Anthropic.Beta.BetaMessage;
  }
}

export const text = (t: string) =>
  ({ type: 'text', text: t, citations: null }) as Anthropic.Beta.BetaTextBlock;
export const toolUse = (id: string, name: string, input: unknown) =>
  ({ type: 'tool_use', id, name, input }) as Anthropic.Beta.BetaToolUseBlock;
