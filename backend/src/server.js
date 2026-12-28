import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { JsonStorage } from './services/storage.js';
import { createHealthRouter } from './routes/health.js';
import { createApiRouter } from './routes/api.js';
import { errorHandler } from './middleware/errorHandler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);
const DATA_DIR = process.env.DATA_DIR || path.resolve(__dirname, '../data');
const SERVE_FRONTEND = process.env.SERVE_FRONTEND === 'true';
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

const storage = new JsonStorage(DATA_DIR);
await storage.init();

const app = express();
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({
  origin: CORS_ORIGIN === '*' ? true : CORS_ORIGIN.split(',').map((s) => s.trim()),
}));
app.use(express.json({ limit: '5mb' }));

// Static localized article images
app.use('/media', express.static(storage.imagesDir));

// API routes
app.use('/api/health', createHealthRouter());
app.use('/api', createApiRouter(storage));

// Optional full-stack serving (Docker / single VPS deployment)
if (SERVE_FRONTEND) {
  const frontendDir = path.resolve(__dirname, '../../frontend');
  app.use(express.static(frontendDir));
  app.get('*', (_req, res) => res.sendFile(path.join(frontendDir, 'index.html')));
}

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Inkwell KB backend listening on http://localhost:${PORT}`);
});
