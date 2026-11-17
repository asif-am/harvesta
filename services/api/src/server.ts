import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import { checkDatabase, closeDatabase } from './db.js';
import { initializeDatabase } from './database.js';
import farmsRouter from './routes/farms.js';
import fieldsRouter from './routes/fields.js';
import cropsRouter from './routes/crops.js';
import soilRouter from './routes/soil.js';
import assistantRouter from './routes/assistant.js';
import marketRouter from './routes/market.js';
import weatherRouter from './routes/weather.js';
import authRouter from './routes/auth.js';
import syncRouter from './routes/sync.js';
import { authenticate, requireAuthInProduction } from './middleware/auth.js';
import { getAIProviderStatus } from './ai/index.js';
import { distillationStore } from './ai/distillation/distillationStore.js';
import {
  exportDistillationToAlpaca,
  generateOllamaDistilledModelfile,
} from './ai/distillation/distillationExporter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const app = express();
const PORT = Number(process.env.PORT ?? 4000);

app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(
  cors({
    origin: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(',').map((v) => v.trim())
      : ['http://localhost:5173'],
    credentials: true,
  }),
);
app.use(express.json({ limit: '10mb' }));
app.use(authenticate);
app.use(
  rateLimit({
    windowMs: 60_000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  }),
);

/* ============================================================
 * HEALTH & DIAGNOSTIC ENDPOINTS
 * ============================================================ */
app.get(['/health', '/api/v1/health', '/api/v1/ai/health'], async (_req, res) => {
  const database = await checkDatabase();
  const aiProviders = getAIProviderStatus();

  res.json({
    ok: true,
    service: 'api',
    version: '4',
    timestamp: new Date().toISOString(),
    dependencies: {
      database,
      ai: aiProviders.some((provider) => provider.available),
    },
  });
});

app.get('/api/v1/modules', (_req, res) => {
  res.json({
    modules: [
      'assistant',
      'voice',
      'scanner',
      'crops',
      'weather',
      'market',
      'soil',
      'fertilizer',
      'economics',
      'alerts',
      'expert',
      'logs',
    ],
  });
});

app.get('/api/v1/ai/status', (_req, res) => {
  res.json({
    providers: getAIProviderStatus(),
  });
});

/* ============================================================
 * PUBLIC OPEN DATA & FARMER INTERFACES
 * ============================================================ */
app.use('/api/v1/auth', authRouter);
app.use(['/api/v1/market', '/api/v4/market'], marketRouter);
app.use('/api/v1/weather', weatherRouter);

// Assistant and Pathology Route Aliases (ADR-025 backward-compatibility matrix)
const assistantRouteAliases = [
  '/api/v1/assistant',
  '/api/v1/ai',
  '/pathology',
  '/plant-pathology',
  '/api/v1/pathology',
  '/api/v1/plant-pathology',
  '/api/v1/chat',
  '/api/v1/notifications',
  '/api/v4/ai',
  '/api/v4',
  '/chat',
];
app.use(assistantRouteAliases, assistantRouter);

/* ============================================================
 * CLOUD-TO-LOCAL DISTILLATION PIPELINE
 * ============================================================ */
app.get('/api/v1/ai/distill', (_req, res) => {
  const pairs = distillationStore.getAll();
  res.json({
    ok: true,
    totalGoldenPairs: pairs.length,
    pairs: pairs.slice(-10),
  });
});

app.post('/api/v1/ai/distill/export', requireAuthInProduction, (_req, res) => {
  try {
    const alpaca = exportDistillationToAlpaca();
    const modelfile = generateOllamaDistilledModelfile();
    res.json({
      ok: true,
      message: 'Distillation dataset exported successfully.',
      samplesCount: alpaca.count,
      alpacaPath: alpaca.filePath,
      modelfilePath: modelfile,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: String(err),
    });
  }
});

/* ============================================================
 * PROTECTED TENANT DATA APIS
 * ============================================================ */
app.use('/api/v1/farms', requireAuthInProduction, farmsRouter);
app.use('/api/v1/fields', requireAuthInProduction, fieldsRouter);
app.use('/api/v1/crops', requireAuthInProduction, cropsRouter);
app.use('/api/v1/soil', requireAuthInProduction, soilRouter);
app.use('/api/v1/sync', requireAuthInProduction, syncRouter);

/* ============================================================
 * 404 & ERROR HANDLING MIDDLEWARE
 * ============================================================ */
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error('[API]', error);
    if (error instanceof Error && error.name === 'ZodError') {
      return res.status(400).json({
        error: 'Invalid request',
        details: error.message,
      });
    }
    if (error instanceof Error && error.stack) {
      console.error('[API]', error.stack);
    }
    res.status(500).json({ error: 'Internal server error' });
  },
);

/* ============================================================
 * LIFECYCLE MANAGEMENT (STARTUP & GRACEFUL SHUTDOWN)
 * ============================================================ */
async function start() {
  try {
    try {
      await initializeDatabase();
    } catch (dbErr) {
      console.warn(
        '[API] Database initialization failed or skipped. Continuing in offline/fallback mode:',
        dbErr instanceof Error ? dbErr.message : dbErr,
      );
    }

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`\n======================================\n          FARM AI V4 API\n======================================\nAPI:       http://localhost:${PORT}\nHealth:    http://localhost:${PORT}/health\nAI:        http://localhost:${PORT}/api/v1/ai/status\nAssistant: http://localhost:${PORT}/api/v1/assistant/chat\n======================================\n`);
    });
  } catch (error) {
    console.error('[API] Startup failed:', error);
    process.exit(1);
  }
}

async function shutdown(signal: string) {
  console.log(`[API] ${signal} received. Shutting down...`);
  await closeDatabase();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

void start();
