import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { authRouter } from './src/server/routes/authRoutes.ts';
import { ownerRouter } from './src/server/routes/ownerRoutes.ts';
import { studentRouter } from './src/server/routes/studentRoutes.ts';
import { teacherRouter } from './src/server/routes/teacherRoutes.ts';
import {
  renewMonthlyFeeCycles,
  runAutomatedFeeReminderCheck,
} from './src/server/services/feeReminderService.ts';
import { getSupabaseEnvStatus } from './src/server/supabaseAdmin.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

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

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`CoachFlow server running on http://0.0.0.0:${port}`);

    // Scheduled monthly fee cycle renewal & overdue reminder check (runs every 15 minutes)
    const runScheduledChecks = () => {
      if (!getSupabaseEnvStatus().configured) return;
      void renewMonthlyFeeCycles().catch((err) =>
        console.error('Scheduled monthly fee cycle renewal failed:', err),
      );
      void runAutomatedFeeReminderCheck().catch((err) =>
        console.error('Scheduled fee reminder check failed:', err),
      );
    };

    const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
    setTimeout(runScheduledChecks, 5000);
    setInterval(runScheduledChecks, FIFTEEN_MINUTES_MS);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CoachFlow server:', err);
  process.exit(1);
});
