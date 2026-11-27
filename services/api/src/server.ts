import { app } from './app.js';
import { closeDatabase } from './db.js';
import { initializeDatabase } from './database.js';

const PORT = Number(process.env.PORT ?? 4000);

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
