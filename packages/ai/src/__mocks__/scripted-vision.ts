import type { LlmConfig } from '../llm';
import {
  normalizeReview,
  type EvidenceReview,
  type VisionAnalyzer,
  type VisionInput,
  type VisionResult,
} from '../vision';

/** MOCK de teste: devolve análises roteirizadas. Nunca usar fora de testes. */
export class MockScriptedVision implements VisionAnalyzer {
  readonly calls: { input: VisionInput; cfg: LlmConfig }[] = [];
  /** provider: o mesmo do modelo configurado no banco, para exercitar o caminho real. */
  constructor(
    private readonly script: EvidenceReview[],
    readonly provider = 'mock',
  ) {}
  async analyze(input: VisionInput, cfg: LlmConfig): Promise<VisionResult> {
    this.calls.push({ input, cfg });
    const next = this.script.shift();
    if (!next) throw new Error('MockScriptedVision sem resposta roteirizada');
    return { review: normalizeReview(next), model: 'mock-vision', usage: { input: 10, output: 5 } };
  }
}
