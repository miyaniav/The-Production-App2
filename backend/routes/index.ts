import { Router } from 'express';
import { healthRouter } from './health.ts';
import { usersRouter } from './users.ts';
import { calendarRouter } from './calendar.ts';
import { geminiRouter } from './gemini.ts';
import { openrouterRouter } from './openrouter.ts';
import { adiRouter } from './adi.ts';
import { taxRouter } from './tax.ts';
import { approvalLinksRouter } from './approvalLinks.ts';
import { billingRouter } from './billing.ts';
import { orgsRouter } from './orgs.ts';
import { docsRouter } from './docs.ts';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/docs', docsRouter);
apiRouter.use('/billing', billingRouter);
apiRouter.use('/orgs', orgsRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/calendar', calendarRouter);
apiRouter.use('/gemini', geminiRouter);
apiRouter.use('/openrouter', openrouterRouter);
apiRouter.use('/adi', adiRouter);
apiRouter.use('/tax', taxRouter);
apiRouter.use('/approval-links', approvalLinksRouter);
