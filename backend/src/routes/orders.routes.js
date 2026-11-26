import { Router } from 'express';
import * as ctrl from '../controllers/order.controller.js';
import { validate } from '../middlewares/validate.middleware.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { rateLimit } from '../middlewares/rateLimit.middleware.js';
import { changeStatusSchema, createOrderSchema, listOrdersQuery, orderParams } from '../validators/messaging.schemas.js';

const router = Router();
const orderLimit = rateLimit({ name: 'order', max: 20, byUser: true });

router.use(requireAuth);

router.post('/', orderLimit, validate({ body: createOrderSchema }), ctrl.create);
router.get('/', validate({ query: listOrdersQuery }), ctrl.list);
router.get('/:id', validate({ params: orderParams }), ctrl.getOne);
router.patch('/:id/status', validate({ params: orderParams, body: changeStatusSchema }), ctrl.changeStatus);

export default router;
