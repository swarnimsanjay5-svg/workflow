import express, { type NextFunction, type Request, type Response } from 'express';
import { authRouter } from './routes/authRoutes.js';
import { ownerRouter } from './routes/ownerRoutes.js';
import { studentRouter } from './routes/studentRoutes.js';
import { teacherRouter } from './routes/teacherRoutes.js';
import { getSupabaseEnvStatus } from './supabaseAdmin.js';

export function createApiApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    const supabase = getSupabaseEnvStatus();
    res.json({
      status: 'ok',
      supabaseConfigured: supabase.configured,
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/owner', ownerRouter);
  app.use('/api/teacher', teacherRouter);
  app.use('/api/student', studentRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    console.error('Work Flow API error:', err);
    if (req.path.startsWith('/api')) {
      res.status(500).json({ error: 'Internal server error.' });
      return;
    }
    next(err);
  });

  return app;
}
