// Loads a summary model with llama.cpp, for the two processes that use one: the writer of minutes and the answerer of questions.

import { getLlama, LlamaChatSession, resolveChatWrapper, type LlamaGrammar } from 'node-llama-cpp';

export type Ask = (prompt: string, form: LlamaGrammar, maxTokens: number, also?: { onText?(text: string): void; signal?: AbortSignal }) => Promise<string>;
export interface Model {
  loaded: { gpu: string; layers: number };
  /** a form for answers, in llama.cpp's own language (GBNF) */
  grammar(g: string): Promise<LlamaGrammar>;
  /** a new chat; each question after the first reuses what was already read */
  chat(): Promise<Ask>;
}

export async function open(o: { model: string; gpu: boolean; threads: number; context: number; system: string; alive(): void }): Promise<Model> {
  const llama = await getLlama({ gpu: o.gpu ? 'auto' : false, build: 'never', skipDownload: true, progressLogs: false, maxThreads: o.threads });
  const model = await llama.loadModel({ modelPath: o.model, gpuLayers: o.gpu ? { fitContext: { contextSize: o.context } } : 0 });
  const context = await model.createContext({ contextSize: o.context, threads: o.threads });
  const sequence = context.getSequence();
  // these models can think at length before they answer, which takes minutes on a small computer
  const chatWrapper = resolveChatWrapper(model, { customWrapperSettings: { gemma4: { reasoning: false }, qwen: { thoughts: 'discourage' } } });
  return {
    loaded: { gpu: String(llama.gpu), layers: model.gpuLayers },
    grammar: (g) => llama.createGrammar({ grammar: g }),
    async chat() {
      await sequence.clearHistory();
      const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: o.system, chatWrapper });
      let last = 0;
      return (prompt, form, maxTokens, also) =>
        session.prompt(prompt, {
          grammar: form,
          maxTokens,
          temperature: 0,
          budgets: { thoughtTokens: 0 },
          signal: also?.signal,
          onTextChunk: (text) => {
            also?.onText?.(text);
            if (Date.now() - last < 5000) return;
            last = Date.now();
            o.alive();
          },
        });
    },
  };
}
