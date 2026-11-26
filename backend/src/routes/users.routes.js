import { Router } from 'express';
import * as ctrl from '../controllers/profile.controller.js';
import * as videoCtrl from '../controllers/video.controller.js';
import * as offerCtrl from '../controllers/offer.controller.js';
import { offersQuery } from '../validators/content.schemas.js';
import { validate } from '../middlewares/validate.middleware.js';
import { optionalAuth, requireAuth } from '../middlewares/auth.middleware.js';
import { pageQuery, updateProfileSchema, userIdParams, userKeyParams } from '../validators/auth.schemas.js';

const router = Router();

// Les routes /me doivent précéder /:key
router.patch('/me', requireAuth, validate({ body: updateProfileSchema }), ctrl.updateMe);
router.post('/me/become-merchant', requireAuth, ctrl.becomeMerchant);

router.get('/:key', optionalAuth, validate({ params: userKeyParams }), ctrl.getProfile);
router.get('/:id/followers', validate({ params: userIdParams, query: pageQuery }), ctrl.listFollowers);
router.get('/:id/videos', optionalAuth, validate({ params: userIdParams, query: pageQuery }), videoCtrl.listByCreator);
router.get('/:id/offers', optionalAuth, validate({ params: userIdParams, query: offersQuery }), offerCtrl.listByMerchant);
router.put('/:id/follow', requireAuth, validate({ params: userIdParams }), ctrl.follow);
router.delete('/:id/follow', requireAuth, validate({ params: userIdParams }), ctrl.unfollow);

export default router;
