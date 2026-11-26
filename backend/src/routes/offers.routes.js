import { Router } from 'express';
import * as ctrl from '../controllers/offer.controller.js';
import { validate } from '../middlewares/validate.middleware.js';
import { optionalAuth, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { activeSchema, createOfferSchema, idParams, offersQuery, updateOfferSchema } from '../validators/content.schemas.js';

const router = Router();

router.get('/', optionalAuth, validate({ query: offersQuery }), ctrl.list);
router.post('/', requireAuth, requireRole('creator_merchant'), validate({ body: createOfferSchema }), ctrl.create);
router.get('/:id', optionalAuth, validate({ params: idParams }), ctrl.getOne);
router.patch('/:id', requireAuth, validate({ params: idParams, body: updateOfferSchema }), ctrl.update);
router.put('/:id/active', requireAuth, validate({ params: idParams, body: activeSchema }), ctrl.setActive);

export default router;
