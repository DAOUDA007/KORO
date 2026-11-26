import { z } from 'zod';

const trimmed = (min, max) => z.string().trim().min(min).max(max);
const optionalText = (max) =>
  z.string().trim().max(max).transform((v) => (v === '' ? null : v)).nullable().optional();

export const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_.]{3,30}$/, "3 à 30 caractères : lettres, chiffres, '_' ou '.'"),
  email: z.email('E-mail invalide').trim().max(254),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ]{8,20}$/, 'Numéro de téléphone invalide')
    .transform((v) => v.replace(/\s+/g, ''))
    .optional(),
  password: z.string().min(8, '8 caractères minimum').max(128),
  displayName: trimmed(1, 60),
  role: z.enum(['buyer', 'creator_merchant']).default('buyer'),
  city: optionalText(80),
  district: optionalText(80),
});

export const loginSchema = z.object({
  identifier: trimmed(3, 254),
  password: z.string().min(1).max(128),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(200),
});

export const updateProfileSchema = z
  .object({
    displayName: trimmed(1, 60).optional(),
    bio: z.string().trim().max(300).optional(),
    avatarUrl: z.url({ protocol: /^https?$/, error: 'URL http(s) attendue' }).max(1000).nullable().optional(),
    city: optionalText(80),
    district: optionalText(80),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Aucun champ à mettre à jour');

export const userKeyParams = z.object({ key: z.string().trim().min(1).max(64) });
export const userIdParams = z.object({ id: z.uuid('Identifiant invalide') });

export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(500).optional(),
});
