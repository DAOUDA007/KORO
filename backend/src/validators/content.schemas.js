import { z } from 'zod';
import { CATEGORIES, OFFER_TYPES } from '../utils/constants.js';

const httpUrl = z
  .url({ protocol: /^https?$/, error: 'URL http(s) attendue' })
  .max(1000);
const optionalText = (max) =>
  z.string().trim().max(max).transform((v) => (v === '' ? null : v)).nullable().optional();
const id = z.uuid('Identifiant invalide');

export const idParams = z.object({ id });
export const commentParams = z.object({ id, commentId: id });

// --- Vidéos ----------------------------------------------------------------

export const feedQuery = z.object({
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(20).default(8),
  city: z.string().trim().min(1).max(80).optional(),
  category: z.enum(CATEGORIES).optional(),
});

export const pageQuery = z.object({
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const sourceSchema = z.object({
  height: z.number().int().refine((h) => [240, 360, 480, 540, 720, 1080].includes(h), 'Résolution non supportée'),
  url: httpUrl,
});

export const createVideoSchema = z.object({
  videoUrl: httpUrl,
  posterUrl: httpUrl.nullable().optional(),
  sources: z.array(sourceSchema).max(5).optional(),
  caption: z.string().trim().max(500).default(''),
  durationSeconds: z.number().int().min(1).max(600).optional(),
  category: z.enum(CATEGORIES).default('autre'),
  city: optionalText(80),
  district: optionalText(80),
  offerId: id.nullable().optional(),
});

export const updateVideoSchema = z
  .object({
    caption: z.string().trim().max(500).optional(),
    posterUrl: httpUrl.nullable().optional(),
    category: z.enum(CATEGORIES).optional(),
    city: optionalText(80),
    district: optionalText(80),
    offerId: id.nullable().optional(),
    isPublished: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Aucun champ à mettre à jour');

export const commentSchema = z.object({ body: z.string().trim().min(1, 'Commentaire vide').max(1000) });

// --- Offres ----------------------------------------------------------------

const offerFields = {
  type: z.enum(OFFER_TYPES),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000),
  // Entier en unité mineure (XOF : francs)
  priceAmount: z.number().int().min(0).max(1_000_000_000),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Code devise ISO 4217 attendu'),
  // null = illimité
  stock: z.number().int().min(0).max(1_000_000).nullable(),
  category: z.enum(CATEGORIES),
  city: optionalText(80),
  district: optionalText(80),
  imageUrl: httpUrl.nullable(),
  isActive: z.boolean(),
};

export const createOfferSchema = z.object({
  ...offerFields,
  type: offerFields.type.default('product'),
  description: offerFields.description.default(''),
  currency: offerFields.currency.default('XOF'),
  stock: offerFields.stock.optional(),
  category: offerFields.category.default('autre'),
  imageUrl: offerFields.imageUrl.optional(),
  isActive: offerFields.isActive.default(true),
  videoId: id.optional(),
});

export const updateOfferSchema = z
  .object(Object.fromEntries(Object.entries(offerFields).map(([k, s]) => [k, s.optional()])))
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Aucun champ à mettre à jour');

export const activeSchema = z.object({ isActive: z.boolean() });

export const offersQuery = z.object({
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  category: z.enum(CATEGORIES).optional(),
  type: z.enum(OFFER_TYPES).optional(),
  city: z.string().trim().min(1).max(80).optional(),
  q: z.string().trim().min(1).max(80).optional(),
  merchantId: id.optional(),
  includeInactive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
