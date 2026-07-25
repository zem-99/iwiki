export type AiProviderId = 'deepseek' | 'mimo';

export type AiModelDefinition = {
  id: string;
  label: string;
  provider: AiProviderId;
};

export const AI_MODELS: AiModelDefinition[] = [
  { id: 'mimo-v2.5-pro', label: 'MiMo v2.5 Pro', provider: 'mimo' },
  { id: 'mimo-v2.5', label: 'MiMo v2.5', provider: 'mimo' },
  { id: 'deepseek-v4-flash', label: 'DeepSeek V4 Flash', provider: 'deepseek' },
  { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', provider: 'deepseek' },
];

const MODEL_MAP = new Map(AI_MODELS.map((m) => [m.id, m]));

export function getModelDefinition(modelId: string): AiModelDefinition | undefined {
  return MODEL_MAP.get(modelId);
}

export function isKnownModel(modelId: string): boolean {
  return MODEL_MAP.has(modelId);
}

/** 默认优先 MiMo Pro，其次 MiMo / DeepSeek */
export function pickDefaultModel(availableIds: string[]): string | null {
  for (const model of AI_MODELS) {
    if (availableIds.includes(model.id)) return model.id;
  }
  return null;
}
