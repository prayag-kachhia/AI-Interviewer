import express, { Express, NextFunction, Request, Response } from 'express';
import cors from 'cors';
import multer from 'multer';
import authRoutes from './routes/auth';
import resumeRoutes from './routes/resume';
import resumeMatchRoutes from './routes/resume-match';
import sessionRoutes from './routes/sessions';
import feedbackRoutes from './routes/feedback';
import insightsRoutes from './routes/insights';
import meRoutes from './routes/me';
import adminRoutes from './routes/admin';
import { runWorker } from './worker';
import { AppError } from './errors';
import { securityHeaders } from './middleware/security-headers';

// No dotenv here: Bun loads apps/api/.env itself (ADR-0009).
const app: Express = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');

// Middleware
app.use(securityHeaders);
// Only the web app may call the API from a browser.
app.use(cors({ origin: process.env.WEB_ORIGIN || 'http://localhost:5173' }));
app.use(express.json());

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/resume', resumeRoutes);
app.use('/api/resume', resumeMatchRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/sessions', feedbackRoutes);
app.use('/api/insights', insightsRoutes);
app.use('/api/me', meRoutes);
app.use('/api/admin', adminRoutes);

// Health check endpoint
app.get('/health', (req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', message: 'Backend is running' });
});

// Unknown API paths answer in the same JSON shape as every other API response.
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ success: false, message: 'Not found' });
});

// Last stop for errors no handler caught: a malformed JSON body, a file over multer's limit,
// or (in Express 5) a rejected promise in an async handler. Without this, Express replies
// with an HTML page that includes the stack trace.
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ success: false, message: err.message });
    return;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const sendFileSizeError = () => {
        if (!res.headersSent) {
          res.status(413).json({
            success: false,
            message: 'File too large. Maximum allowed size is 5 MB.',
          });
        }
      };

      if (!req.readableEnded) {
        req.once('end', sendFileSizeError);
        req.resume();
      } else {
        sendFileSizeError();
      }
      return;
    }

    res.status(400).json({ success: false, message: err.message });
    return;
  }
  const status =
    typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
      ? err.status
      : 500;
  if (status >= 500) {
    console.error('Unhandled error:', err);
    res.status(500).json({ success: false, message: 'Internal server error' });
    return;
  }
  res.status(status).json({ success: false, message: 'Invalid request' });
}

app.use(errorHandler);

// Start server
if (process.env.NODE_ENV !== 'test') {
  // 0.0.0.0 so the server is reachable inside a container (Cloud Run).
  app.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`Server is running on http://localhost:${PORT}`);
  });

  // One feedback worker runs inside the API so `bun run dev` is enough for the
  // full flow. Set WORKER=off to run workers separately (`bun run worker`).
  if (process.env.WORKER !== 'off') {
    runWorker(`api-${process.pid}`);
  }
}

export default app;
