import { Router, Request, Response } from 'express';
import { createRateLimiter, requireAuth } from '../middleware/auth.ts';
import {
  OPENROUTER_MODELS,
  createOpenRouterChatCompletion,
  getOpenRouterApiKey,
  normalizeMessagesForOpenRouter,
  resolveOpenRouterModel,
  streamOpenRouterChatCompletion,
} from '../lib/openrouter.ts';

export const openrouterRouter = Router();

openrouterRouter.use(requireAuth);
openrouterRouter.use(createRateLimiter(30, 60_000));

function resolveRequestSiteUrl(req: Request): string | undefined {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && /^https?:\/\//i.test(origin)) {
    return origin;
  }
  return undefined;
}

openrouterRouter.get('/status', (_req: Request, res: Response) => {
  return res.json({
    configured: Boolean(getOpenRouterApiKey()),
    defaultModel: 'openai/gpt-4o',
    models: OPENROUTER_MODELS,
  });
});

openrouterRouter.post('/chat', async (req: Request, res: Response) => {
  try {
    const {
      messages,
      model: requestedModel,
      systemInstruction,
      stream,
    } = req.body || {};

    if (!Array.isArray(messages) || messages.length === 0) {
      return res
        .status(400)
        .json({ error: 'Messages array is required with at least one message' });
    }

    const selectedModel = resolveOpenRouterModel(requestedModel);
    const normalizedMessages = normalizeMessagesForOpenRouter(messages, systemInstruction);

    if (normalizedMessages.length === 0) {
      return res
        .status(400)
        .json({ error: 'At least one non-empty message is required' });
    }

    const siteUrl = resolveRequestSiteUrl(req);

    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      try {
        await streamOpenRouterChatCompletion(
          {
            model: selectedModel,
            messages: normalizedMessages,
            siteUrl,
            siteTitle: 'StageGrid AV',
          },
          (deltaText) => {
            res.write(`data: ${JSON.stringify({ text: deltaText })}\n\n`);
          }
        );

        res.write('data: [DONE]\n\n');
        res.end();
      } catch (streamErr: any) {
        const status = typeof streamErr?.status === 'number' ? streamErr.status : 500;
        const message = streamErr?.message || 'Error streaming response from OpenRouter';
        if (status >= 500) {
          console.error('OpenRouter streaming error:', message);
        } else {
          console.warn(`OpenRouter streaming rejected (${status}):`, message);
        }
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        res.end();
      }
      return;
    }

    const result = await createOpenRouterChatCompletion({
      model: selectedModel,
      messages: normalizedMessages,
      siteUrl,
      siteTitle: 'StageGrid AV',
    });

    return res.json({
      text: result.text,
      model: result.model,
      provider: 'openrouter',
      usage: result.usage,
      sources: [],
    });
  } catch (error: any) {
    const status = typeof error?.status === 'number' && error.status >= 400 ? error.status : 500;
    const message = error?.message || 'Internal server error while processing OpenRouter chat';
    if (status >= 500) {
      console.error('OpenRouter Chat endpoint error:', message);
    } else {
      console.warn(`OpenRouter Chat rejected (${status}):`, message);
    }

    return res.status(status).json({
      error: message,
      details: error?.details ?? null,
    });
  }
});
