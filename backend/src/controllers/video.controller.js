import * as service from '../services/video.service.js';

export async function feed(req, res) {
  const page = await service.getFeed(req.valid.query, req.user?.id);
  res.set('X-Cache', page.cached ? 'HIT' : 'MISS');
  res.json({ items: page.items, nextCursor: page.nextCursor });
}

export async function getOne(req, res) {
  res.json({ video: await service.getVideo(req.valid.params.id, req.user?.id) });
}

export async function listByCreator(req, res) {
  res.json(await service.listCreatorVideos(req.valid.params.id, req.valid.query, req.user?.id));
}

export async function create(req, res) {
  res.status(201).json({ video: await service.publish(req.user, req.valid.body) });
}

export async function update(req, res) {
  res.json({ video: await service.updateVideo(req.user, req.valid.params.id, req.valid.body) });
}

export async function remove(req, res) {
  await service.deleteVideo(req.user, req.valid.params.id);
  res.status(204).end();
}

export async function like(req, res) {
  res.json(await service.like(req.user.id, req.valid.params.id));
}

export async function unlike(req, res) {
  res.json(await service.unlike(req.user.id, req.valid.params.id));
}

export async function share(req, res) {
  res.json(await service.share(req.valid.params.id));
}

export async function view(req, res) {
  res.json(await service.recordView(req.valid.params.id, { userId: req.user?.id, ip: req.ip }));
}

export async function listComments(req, res) {
  res.json(await service.listComments(req.valid.params.id, req.valid.query));
}

export async function addComment(req, res) {
  res.status(201).json(await service.addComment(req.user.id, req.valid.params.id, req.valid.body.body));
}

export async function deleteComment(req, res) {
  res.json(await service.deleteComment(req.user, req.valid.params.id, req.valid.params.commentId));
}
