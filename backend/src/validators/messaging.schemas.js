import { z } from 'zod';
import { ORDER_STATUSES } from '../utils/constants.js';

const id = z.uuid('Identifiant invalide');
const httpUrl = z.url({ protocol: /^https?$/, error: 'URL http(s) attendue' }).max(1000);

export const conversationParams = z.object({ id });

export const openConversationSchema = z
  .object({
    recipientId: id.optional(),
    offerId: id.optional(),
    videoId: id.optional(),
  })
  .refine((v) => v.recipientId || v.offerId, 'recipientId ou offerId requis');

export const listMessagesQuery = z
  .object({
    before: z.coerce.number().int().positive().optional(),
    after: z.coerce.number().int().nonnegative().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .refine((v) => !(v.before !== undefined && v.after !== undefined), 'before et after sont exclusifs');

// Les clients ne peuvent envoyer que des messages « humains » ; les cartes
// commande et les messages système sont produits par le serveur.
export const sendMessageSchema = z
  .object({
    clientId: id.optional(),
    type: z.enum(['text', 'image', 'video', 'audio', 'offer']).default('text'),
    body: z.string().trim().max(4000).default(''),
    mediaUrl: httpUrl.optional(),
    mediaDuration: z.number().int().min(0).max(3600).optional(),
    offerId: id.optional(),
  })
  .superRefine((m, ctx) => {
    if (m.type === 'text' && !m.body) ctx.addIssue({ code: 'custom', path: ['body'], message: 'Message vide' });
    if (['image', 'video', 'audio'].includes(m.type) && !m.mediaUrl) {
      ctx.addIssue({ code: 'custom', path: ['mediaUrl'], message: 'mediaUrl requis pour ce type de message' });
    }
    if (m.type === 'offer' && !m.offerId) ctx.addIssue({ code: 'custom', path: ['offerId'], message: 'offerId requis' });
  });

export const readSchema = z.object({ upToSeq: z.number().int().positive() });
export const deliveredSchema = z.object({
  conversationId: id.optional(),
  upToSeq: z.number().int().positive().optional(),
});
export const conversationRefSchema = z.object({ conversationId: id });
export const presenceQuerySchema = z.object({ userIds: z.array(id).max(200) });

// --- Commandes -------------------------------------------------------------

export const orderParams = z.object({ id });

export const createOrderSchema = z.object({
  offerId: id,
  quantity: z.number().int().min(1).max(999).default(1),
  note: z.string().trim().max(500).default(''),
  videoId: id.optional(),
});

export const changeStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES.filter((s) => s !== 'pending')),
  note: z.string().trim().max(500).default(''),
});

export const listOrdersQuery = z.object({
  role: z.enum(['buyer', 'merchant', 'all']).default('buyer'),
  status: z.enum(ORDER_STATUSES).optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
