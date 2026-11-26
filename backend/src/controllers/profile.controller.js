import * as profiles from '../services/profile.service.js';

export async function getProfile(req, res) {
  res.json({ user: await profiles.getProfile(req.valid.params.key, req.user?.id) });
}

export async function updateMe(req, res) {
  res.json({ user: await profiles.updateMyProfile(req.user.id, req.valid.body) });
}

export async function becomeMerchant(req, res) {
  res.json(await profiles.becomeMerchant(req.user.id));
}

export async function follow(req, res) {
  res.json(await profiles.follow(req.user.id, req.valid.params.id));
}

export async function unfollow(req, res) {
  res.json(await profiles.unfollow(req.user.id, req.valid.params.id));
}

export async function listFollowers(req, res) {
  res.json(await profiles.listFollowers(req.valid.params.id, req.valid.query));
}
