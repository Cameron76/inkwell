import { Router } from 'express';
import { validateClipUrl } from '../middleware/errorHandler.js';
import { clipArticle } from '../services/clipper.js';

export function createApiRouter(storage) {
  const router = Router();

  router.get('/data', async (_req, res, next) => {
    try {
      const data = await storage.read();
      res.json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.put('/data', async (req, res, next) => {
    try {
      const saved = await storage.write(req.body || {});
      res.json({ ok: true, data: saved });
    } catch (err) {
      next(err);
    }
  });

  router.post('/clip', async (req, res, next) => {
    try {
      const rawUrl = String(req.body?.url || '').trim();
      const parsed = validateClipUrl(rawUrl);
      const article = await clipArticle(parsed, storage.imagesDir);

      // Persist immediately in backend store
      const current = await storage.read();
      current.articles.unshift(article);
      await storage.write(current);

      res.json({ ok: true, article });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
