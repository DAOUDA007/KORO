import { Router } from 'express';
import * as ctrl from '../controllers/video.controller.js';
import { validate } from '../middlewares/validate.middleware.js';
import { optionalAuth, requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { rateLimit } from '../middlewares/rateLimit.middleware.js';
import {
  commentParams, commentSchema, createVideoSchema, feedQuery, idParams, pageQuery, updateVideoSchema,
} from '../validators/content.schemas.js';

const router = Router();
const commentLimit = rateLimit({ name: 'comment', max: 20, byUser: true });

router.get('/feed', optionalAuth, validate({ query: feedQuery }), ctrl.feed);

router.post('/', requireAuth, requireRole('creator_merchant'), validate({ body: createVideoSchema }), ctrl.create);
router.get('/:id', optionalAuth, validate({ params: idParams }), ctrl.getOne);
router.patch('/:id', requireAuth, validate({ params: idParams, body: updateVideoSchema }), ctrl.update);
router.delete('/:id', requireAuth, validate({ params: idParams }), ctrl.remove);

router.put('/:id/like', requireAuth, validate({ params: idParams }), ctrl.like);
router.delete('/:id/like', requireAuth, validate({ params: idParams }), ctrl.unlike);
router.post('/:id/share', optionalAuth, validate({ params: idParams }), ctrl.share);
router.post('/:id/view', optionalAuth, validate({ params: idParams }), ctrl.view);

router.get('/:id/comments', validate({ params: idParams, query: pageQuery }), ctrl.listComments);
router.post('/:id/comments', requireAuth, commentLimit, validate({ params: idParams, body: commentSchema }), ctrl.addComment);
router.delete('/:id/comments/:commentId', requireAuth, validate({ params: commentParams }), ctrl.deleteComment);

export default router;
