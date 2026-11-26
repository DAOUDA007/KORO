import * as auth from '../services/auth.service.js';

const meta = (req) => ({ userAgent: req.get('user-agent') });

export async function register(req, res) {
  res.status(201).json(await auth.register(req.valid.body, meta(req)));
}

export async function login(req, res) {
  res.json(await auth.login(req.valid.body, meta(req)));
}

export async function refresh(req, res) {
  res.json(await auth.refresh(req.valid.body.refreshToken, meta(req)));
}

export async function logout(req, res) {
  await auth.logout(req.valid.body.refreshToken);
  res.status(204).end();
}

export async function me(req, res) {
  res.json({ user: await auth.me(req.user.id) });
}
