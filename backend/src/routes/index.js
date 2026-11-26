import { Router } from 'express';
import { checkDb } from '../config/db.js';
import { isRedisReady, redis } from '../config/redis.js';
import authRoutes from './auth.routes.js';
import userRoutes from './users.routes.js';
import videoRoutes from './videos.routes.js';
import offerRoutes from './offers.routes.js';
import conversationRoutes from './conversations.routes.js';
import orderRoutes from './orders.routes.js';
import * as offerCtrl from '../controllers/offer.controller.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { rateLimit } from '../middlewares/rateLimit.middleware.js';
import { uploadSingle } from '../middlewares/upload.middleware.js';

const uploadLimit = rateLimit({ name: 'upload', max: 30, byUser: true });

const router = Router();

router.get('/health', async (_req, res) => {
  let db = 'up';
  try {
    await checkDb();
  } catch {
    db = 'down';
  }
  const cache = redis ? (isRedisReady() ? 'up' : 'down') : 'disabled';
  res.status(db === 'up' ? 200 : 503).json({ status: db === 'up' ? 'ok' : 'degraded', db, redis: cache });
});

router.get('/meta', offerCtrl.meta);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/videos', videoRoutes);
router.use('/offers', offerRoutes);
router.use('/conversations', conversationRoutes);
router.use('/orders', orderRoutes);
router.post('/uploads', requireAuth, uploadLimit, uploadSingle, offerCtrl.upload);

export default router;
