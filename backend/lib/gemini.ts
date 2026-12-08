import { GoogleGenAI } from '@google/genai';

const PLACEHOLDER_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'GEMINI_API_KEY',
  'undefined',
  'null',
]);

function cleanEnvKey(raw: string | undefined): string {
  return (raw || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

export function getGeminiApiKey(): string | null {
  const candidates = [cleanEnvKey(process.env.GEMINI_API_KEY), cleanEnvKey(process.env.API_KEY)];
  for (const candidate of candidates) {
    if (!candidate || PLACEHOLDER_KEYS.has(candidate)) continue;
    // OAuth bearer tokens (e.g. ya29.*) are rejected by generativelanguage API-key endpoints with ACCESS_TOKEN_TYPE_UNSUPPORTED
    if (candidate.startsWith('ya29.') || /^bearer\s+/i.test(candidate)) continue;
    return candidate;
  }
  return null;
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    const err: any = new Error(
      'GEMINI_API_KEY is missing, a placeholder, or an unsupported OAuth token. Please configure a valid Gemini API key in Settings > Secrets.'
    );
    err.status = 401;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getDecisionsClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    const err: any = new Error(
      'GEMINI_API_KEY is missing, a placeholder, or an unsupported OAuth token. Please configure a valid Gemini API key in Settings > Secrets.'
    );
    err.status = 401;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function parseGeminiError(error: any, fallbackMessage = 'Gemini API request failed.'): {
  status: number;
  message: string;
  details: any;
} {
  let status = typeof error?.status === 'number' && error.status >= 400 ? error.status : 500;
  let message =
    typeof error?.message === 'string' && error.message.trim()
      ? error.message.trim()
      : fallbackMessage;
  let details = error?.errorDetails ?? null;
  let reason = '';
  let apiStatus = '';

  // @google/genai ApiError (especially from streaming) can wrap Google's JSON payload 1-2 layers deep
  for (let depth = 0; depth < 4; depth++) {
    if (!message.startsWith('{')) break;
    try {
      const parsed = JSON.parse(message);
      const nested = parsed?.error || parsed;
      if (typeof nested?.code === 'number' && nested.code >= 400) {
        status = nested.code;
      }
      if (typeof nested?.status === 'string' && nested.status.trim()) {
        apiStatus = nested.status.trim();
      }
      if (Array.isArray(nested?.details)) {
        details = nested.details;
        const info = nested.details.find((d: any) => typeof d?.reason === 'string');
        if (info?.reason) {
          reason = info.reason;
        }
      }
      if (typeof nested?.message === 'string' && nested.message.trim()) {
        message = nested.message.trim();
      } else {
        break;
      }
    } catch {
      break;
    }
  }

  const lowerMsg = message.toLowerCase();

  if (
    status === 401 ||
    reason === 'ACCESS_TOKEN_TYPE_UNSUPPORTED' ||
    reason === 'API_KEY_INVALID' ||
    reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' ||
    lowerMsg.includes('api key not valid')
  ) {
    return {
      status: status === 400 ? 401 : status,
      message:
        'Gemini API key is missing, invalid, or an unsupported token type. Please check or select a valid Gemini API key in Settings > Secrets.',
      details,
    };
  }

  if (
    status === 402 ||
    status === 429 ||
    apiStatus === 'RESOURCE_EXHAUSTED' ||
    reason === 'RESOURCE_EXHAUSTED' ||
    lowerMsg.includes('prepayment credits are depleted') ||
    lowerMsg.includes('quota')
  ) {
    const cleanUpstream = message.replace(/\s+/g, ' ').trim();
    return {
      status: status === 402 ? 402 : 429,
      message: lowerMsg.includes('prepayment credits')
        ? `Gemini API billing credits depleted (${cleanUpstream}) You can also switch to another billing-enabled key in Settings > Secrets.`
        : 'Gemini API quota exceeded or model requires a billing-enabled key. Check your key and quota in Settings > Secrets.',
      details,
    };
  }

  return { status, message, details };
}
