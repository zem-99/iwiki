export interface RagCitation {
  pageId: string;
  spaceId: string;
  title: string;
  excerpt: string;
}

export interface RagMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  thinking?: string;
  citations?: RagCitation[];
  streaming?: boolean;
}

export type AiScope = 'global' | 'document' | 'space' | 'pages';

export interface AskRagOptions {
  scope?: AiScope;
  pageId?: string;
  spaceId?: string;
  pageIds?: string[];
  searchQuery?: string;
  model?: string;
  history?: { role: 'user' | 'assistant'; content: string }[];
}

export { askRag, askRagStream } from './ai-rag-client';
