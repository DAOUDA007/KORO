import * as service from '../services/conversation.service.js';

export async function open(req, res) {
  const result = await service.openConversation(req.user, req.valid.body);
  res.status(result.created ? 201 : 200).json(result);
}

export async function list(req, res) {
  res.json(await service.listConversations(req.user.id, req.valid.query));
}

export async function unread(req, res) {
  res.json(await service.unreadTotal(req.user.id));
}

export async function getOne(req, res) {
  res.json({ conversation: await service.getConversation(req.user.id, req.valid.params.id) });
}

export async function listMessages(req, res) {
  res.json(await service.listMessages(req.user.id, req.valid.params.id, req.valid.query));
}

export async function send(req, res) {
  const { message, duplicate } = await service.sendMessage(req.user, req.valid.params.id, req.valid.body);
  res.status(duplicate ? 200 : 201).json({ message, duplicate });
}

export async function read(req, res) {
  res.json(await service.markRead(req.user.id, req.valid.params.id, req.valid.body.upToSeq));
}
