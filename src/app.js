import express from 'express';
import { createApplicationsRouter } from './routes/applications.js';
import { ApplicationService } from './services/applicationService.js';
import { ApplicationStore } from './store/applicationStore.js';
import { AppError } from './utils/validation.js';

/**
 * Creates a configured Express application instance.
 * Accepts optional store/service dependencies for isolated testing.
 */
export function createApp(options = {}) {
  const store = options.store || new ApplicationStore({
    storePath: options.storePath,
    seedSourcePath: options.seedSourcePath
  });
  const applicationService = options.applicationService || new ApplicationService(store);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ strict: true }));

  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'build-application-api',
      mode: 'local-first-synthetic'
    });
  });

  app.use('/applications', createApplicationsRouter(applicationService));

  app.use((req, res) => {
    res.status(404).json({
      error: `Route ${req.method} ${req.originalUrl} not found.`
    });
  });

  app.use((err, _req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({
        error: 'Invalid JSON payload.',
        details: err.message
      });
    }

    if (err instanceof AppError) {
      const responseBody = { error: err.message };
      if (err.details !== undefined) {
        responseBody.details = err.details;
      }
      return res.status(err.statusCode).json(responseBody);
    }

    console.error('Unhandled server error:', err);
    return res.status(500).json({
      error: 'Internal server error.'
    });
  });

  return { app, store, applicationService };
}
