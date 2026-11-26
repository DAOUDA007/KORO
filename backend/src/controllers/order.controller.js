import * as service from '../services/order.service.js';

const withActions = (order, user) => ({ ...order, allowedTransitions: service.allowedTransitions(order, user) });

export async function create(req, res) {
  const { order, message } = await service.createOrder(req.user, req.valid.body);
  res.status(201).json({ order: withActions(order, req.user), message });
}

export async function list(req, res) {
  res.json(await service.listOrders(req.user, req.valid.query));
}

export async function getOne(req, res) {
  res.json({ order: await service.getOrder(req.user, req.valid.params.id) });
}

export async function changeStatus(req, res) {
  const { order, message } = await service.changeStatus(req.user, req.valid.params.id, req.valid.body);
  res.json({ order: withActions(order, req.user), message });
}
