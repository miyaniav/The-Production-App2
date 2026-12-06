import { Router, Request, Response } from 'express';
import {
  buildOpenApi31Spec,
  OPENAPI_SERVER_URL,
} from '../../src/data/openApiSpec.ts';

export const docsRouter = Router();

function getCanonicalServerUrl(): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // fallback below
    }
  }
  return OPENAPI_SERVER_URL;
}

docsRouter.get('/openapi.json', (req: Request, res: Response) => {
  const spec = buildOpenApi31Spec(getCanonicalServerUrl());
  if (req.query.download === '1') {
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="stagegrid-av-openapi-3.1.json"'
    );
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.send(JSON.stringify(spec, null, 2));
});
