import * as service from '../services/offer.service.js';
import { publicUrlFor, ALLOWED_TYPES } from '../middlewares/upload.middleware.js';
import { badRequest } from '../utils/errors.js';
import { CATEGORIES, OFFER_TYPES } from '../utils/constants.js';

export async function list(req, res) {
  res.json(await service.listOffers(req.valid.query, req.user));
}

export async function listByMerchant(req, res) {
  res.json(await service.listOffers({ ...req.valid.query, merchantId: req.valid.params.id }, req.user));
}

export async function getOne(req, res) {
  res.json({ offer: await service.getOffer(req.valid.params.id, req.user) });
}

export async function create(req, res) {
  res.status(201).json({ offer: await service.createOffer(req.user, req.valid.body) });
}

export async function update(req, res) {
  res.json({ offer: await service.updateOffer(req.user, req.valid.params.id, req.valid.body) });
}

export async function setActive(req, res) {
  res.json({ offer: await service.setActive(req.user, req.valid.params.id, req.valid.body.isActive) });
}

export function upload(req, res) {
  if (!req.file) throw badRequest('Aucun fichier reçu (champ « file »)', undefined, 'NO_FILE');
  res.status(201).json({
    url: publicUrlFor(req.file.path),
    kind: ALLOWED_TYPES[req.file.mimetype][0],
    mimeType: req.file.mimetype,
    size: req.file.size,
  });
}

export function meta(_req, res) {
  res.json({ categories: CATEGORIES, offerTypes: OFFER_TYPES });
}
