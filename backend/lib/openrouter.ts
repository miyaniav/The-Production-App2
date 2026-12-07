export interface OpenRouterChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OpenRouterCompletionOptions {
  model: string;
  messages: OpenRouterChatMessage[];
  siteUrl?: string;
  siteTitle?: string;
}

export interface OpenRouterModelDefinition {
  id: string;
  label: string;
  description: string;
  speed: string;
}

export const OPENROUTER_MODELS: OpenRouterModelDefinition[] = [
  {
    id: 'openai/gpt-4o',
    label: 'OpenAI GPT-4o (OpenRouter)',
    description: 'Flagship multimodal reasoning and structured production planning via OpenRouter.',
    speed: 'Balanced',
  },
  {
    id: 'openai/gpt-4o-mini',
    label: 'OpenAI GPT-4o Mini (OpenRouter)',
    description: 'Fast, cost-efficient GPT-4o model for quick AV checklists and client copy.',
    speed: 'Fast',
  },
  {
    id: 'anthropic/claude-sonnet-4',
    label: 'Claude Sonnet 4 (OpenRouter)',
    description: 'High-precision technical writing, run-of-show drafting, and RFPs via OpenRouter.',
    speed: 'Balanced',
  },
  {
    id: 'meta-llama/llama-3.3-70b-instruct',
    label: 'Llama 3.3 70B (OpenRouter)',
    description: 'Open-weights 70B instruct model routed through OpenRouter.',
    speed: 'Fast',
  },
  {
    id: 'deepseek/deepseek-chat',
    label: 'DeepSeek Chat (OpenRouter)',
    description: 'High-efficiency technical reasoning and calculations via OpenRouter.',
    speed: 'Fast',
  },
];

const OPENROUTER_MODEL_SET = new Set(OPENROUTER_MODELS.map((m) => m.id));

const PLACEHOLDER_KEYS = new Set([
  'MY_OPENROUTER_API_KEY',
  'YOUR_OPENROUTER_API_KEY',
  '<OPENROUTER_API_KEY>',
  'OPENROUTER_API_KEY',
  'undefined',
  'null',
]);

function cleanEnvValue(raw: string | undefined): string {
  return (raw || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

export function getOpenRouterApiKey(): string | null {
  const candidate = cleanEnvValue(process.env.OPENROUTER_API_KEY);
  if (!candidate || PLACEHOLDER_KEYS.has(candidate)) return null;
  if (/^bearer\s+/i.test(candidate)) {
    return candidate.replace(/^bearer\s+/i, '').trim() || null;
  }
  return candidate;
}

export function isOpenRouterModel(model: unknown): model is string {
  if (typeof model !== 'string') return false;
  const trimmed = model.trim();
  if (OPENROUTER_MODEL_SET.has(trimmed)) return true;
  // Allow explicit provider/model slugs (e.g. openai/gpt-4o, google/gemini-2.5-pro)
  return /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9._:-]*$/i.test(trimmed);
}

export function resolveOpenRouterModel(requested: unknown): string {
  if (typeof requested === 'string' && isOpenRouterModel(requested)) {
    return requested.trim();
  }
  return 'openai/gpt-4o';
}

function buildOpenRouterHeaders(
  apiKey: string,
  siteUrl?: string,
  siteTitle?: string
): Record<string, string> {
  const resolvedSiteUrl =
    cleanEnvValue(siteUrl) ||
    cleanEnvValue(process.env.OPENROUTER_SITE_URL) ||
    cleanEnvValue(process.env.APP_URL) ||
    'https://stagegrid.web.app';
  const resolvedTitle =
    cleanEnvValue(siteTitle) ||
    cleanEnvValue(process.env.OPENROUTER_SITE_TITLE) ||
    'StageGrid AV';

  return {
    Authorization: `Bearer ${apiKey}`,
    'HTTP-Referer': resolvedSiteUrl,
    'X-Title': resolvedTitle,
    'Content-Type': 'application/json',
  };
}

export function normalizeMessagesForOpenRouter(
  messages: Array<{ role?: string; content?: string }>,
  systemInstruction?: string
): OpenRouterChatMessage[] {
  const result: OpenRouterChatMessage[] = [];
  if (typeof systemInstruction === 'string' && systemInstruction.trim().length > 0) {
    result.push({
      role: 'system',
      content: systemInstruction.trim(),
    });
  }
  for (const m of messages) {
    const content = typeof m?.content === 'string' ? m.content : '';
    if (!content.trim()) continue;
    const role: 'system' | 'user' | 'assistant' =
      m.role === 'system'
        ? 'system'
        : m.role === 'model' || m.role === 'assistant'
          ? 'assistant'
          : 'user';
    result.push({ role, content });
  }
  return result;
}

export async function parseOpenRouterErrorResponse(
  upstream: Response
): Promise<{ status: number; message: string; details: unknown }> {
  let rawText = '';
  try {
    rawText = await upstream.text();
  } catch {
    rawText = '';
  }

  let message = `OpenRouter request failed with status ${upstream.status}.`;
  let details: unknown = null;

  if (rawText) {
    try {
      const parsed = JSON.parse(rawText);
      const errObj = parsed?.error || parsed;
      if (typeof errObj?.message === 'string' && errObj.message.trim()) {
        message = errObj.message.trim();
      }
      details = errObj?.metadata ?? errObj ?? null;
    } catch {
      message = rawText.slice(0, 400);
    }
  }

  if (upstream.status === 401 || upstream.status === 403) {
    return {
      status: 401,
      message:
        'OPENROUTER_API_KEY is missing or rejected by OpenRouter. Please configure a valid key in Settings > Secrets.',
      details,
    };
  }

  if (upstream.status === 402 || upstream.status === 429) {
    return {
      status: upstream.status,
      message:
        upstream.status === 402
          ? `OpenRouter credits insufficient (${message}).`
          : `OpenRouter rate limit or quota exceeded (${message}).`,
      details,
    };
  }

  return {
    status: upstream.status >= 400 ? upstream.status : 502,
    message,
    details,
  };
}

export async function createOpenRouterChatCompletion(
  options: OpenRouterCompletionOptions
): Promise<{ text: string; model: string; usage: unknown }> {
  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    const err: any = new Error(
      'OPENROUTER_API_KEY is missing or a placeholder. Configure OPENROUTER_API_KEY in Settings > Secrets.'
    );
    err.status = 401;
    throw err;
  }

  const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: buildOpenRouterHeaders(apiKey, options.siteUrl, options.siteTitle),
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      stream: false,
    }),
  });

  if (!upstream.ok) {
    const parsed = await parseOpenRouterErrorResponse(upstream);
    const err: any = new Error(parsed.message);
    err.status = parsed.status;
    err.details = parsed.details;
    throw err;
  }

  const data: any = await upstream.json();
  const content = data?.choices?.[0]?.message?.content;
  const text =
    typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? content
            .map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
            .join('')
        : '';

  return {
    text,
    model: typeof data?.model === 'string' ? data.model : options.model,
    usage: data?.usage ?? null,
  };
}

export async function streamOpenRouterChatCompletion(
  options: OpenRouterCompletionOptions,
  onDelta: (deltaText: string) => void
): Promise<{ model: string }> {
  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    const err: any = new Error(
      'OPENROUTER_API_KEY is missing or a placeholder. Configure OPENROUTER_API_KEY in Settings > Secrets.'
    );
    err.status = 401;
    throw err;
  }

  const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: buildOpenRouterHeaders(apiKey, options.siteUrl, options.siteTitle),
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      stream: true,
    }),
  });

  if (!upstream.ok) {
    const parsed = await parseOpenRouterErrorResponse(upstream);
    const err: any = new Error(parsed.message);
    err.status = parsed.status;
    err.details = parsed.details;
    throw err;
  }

  if (!upstream.body) {
    const err: any = new Error('OpenRouter streaming response body is empty.');
    err.status = 502;
    throw err;
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let resolvedModel = options.model;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith(':') || !line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (dataStr === '[DONE]') {
        return { model: resolvedModel };
      }
      try {
        const parsed = JSON.parse(dataStr);
        if (typeof parsed?.model === 'string') {
          resolvedModel = parsed.model;
        }
        if (parsed?.error?.message) {
          const err: any = new Error(String(parsed.error.message));
          err.status = typeof parsed.error.code === 'number' ? parsed.error.code : 502;
          throw err;
        }
        const delta = parsed?.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          onDelta(delta);
        }
      } catch (err: any) {
        if (err instanceof SyntaxError) {
          continue;
        }
        throw err;
      }
    }
  }

  return { model: resolvedModel };
}
