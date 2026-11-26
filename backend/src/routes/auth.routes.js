import { Router } from 'express';
import * as ctrl from '../controllers/auth.controller.js';
import { validate } from '../middlewares/validate.middleware.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { authRateLimit } from '../middlewares/rateLimit.middleware.js';
import { loginSchema, refreshSchema, registerSchema } from '../validators/auth.schemas.js';

const router = Router();

router.post('/register', authRateLimit, validate({ body: registerSchema }), ctrl.register);
router.post('/login', authRateLimit, validate({ body: loginSchema }), ctrl.login);
router.post('/refresh', validate({ body: refreshSchema }), ctrl.refresh);
router.post('/logout', validate({ body: refreshSchema }), ctrl.logout);
router.get('/me', requireAuth, ctrl.me);

export default router;
