import type { RagCitation, AskRagOptions } from './ai-rag';
import { api, askAiStream } from './api';

export async function askRag(
  question: string,
  options: AskRagOptions = {}
): Promise<{ answer: string; citations: RagCitation[] }> {
  return api.askAi(question, options);
}

export interface AskRagStreamHandlers {
  onCitations?: (citations: RagCitation[]) => void;
  onDelta?: (content: string) => void;
  onThinking?: (content: string) => void;
  onError?: (message: string) => void;
}

export async function askRagStream(
  question: string,
  options: AskRagOptions = {},
  handlers: AskRagStreamHandlers = {},
  signal?: AbortSignal
): Promise<void> {
  await askAiStream(question, options, handlers, signal);
}
