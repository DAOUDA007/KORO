import { Router } from 'express';
import * as ctrl from '../controllers/conversation.controller.js';
import { validate } from '../middlewares/validate.middleware.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { rateLimit } from '../middlewares/rateLimit.middleware.js';
import { pageQuery } from '../validators/content.schemas.js';
import {
  conversationParams, listMessagesQuery, openConversationSchema, readSchema, sendMessageSchema,
} from '../validators/messaging.schemas.js';

const router = Router();
const sendLimit = rateLimit({ name: 'msg', max: 60, byUser: true });

router.use(requireAuth);

router.get('/', validate({ query: pageQuery }), ctrl.list);
router.post('/', validate({ body: openConversationSchema }), ctrl.open);
router.get('/unread-count', ctrl.unread);
router.get('/:id', validate({ params: conversationParams }), ctrl.getOne);
router.get('/:id/messages', validate({ params: conversationParams, query: listMessagesQuery }), ctrl.listMessages);
router.post('/:id/messages', sendLimit, validate({ params: conversationParams, body: sendMessageSchema }), ctrl.send);
router.post('/:id/read', validate({ params: conversationParams, body: readSchema }), ctrl.read);

export default router;
