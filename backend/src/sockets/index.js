import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { duplicateRedis } from '../config/redis.js';
import { verifyAccessToken, jwt } from '../utils/tokens.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { attachIo, conversationRoom, emitToUsers, userRoom } from './emitter.js';
import * as presence from '../services/presence.service.js';
import * as conversations from '../services/conversation.service.js';
import { listContactIds } from '../repositories/follow.repository.js';
import { formatZodIssues } from '../middlewares/validate.middleware.js';
import {
  conversationRefSchema, deliveredSchema, presenceQuerySchema, readSchema, sendMessageSchema,
} from '../validators/messaging.schemas.js';

/** Limiteur par socket : `max` événements par `windowMs`. */
function socketLimiter(max, windowMs) {
  let count = 0;
  let resetAt = Date.now() + windowMs;
  return () => {
    const now = Date.now();
    if (now > resetAt) {
      count = 0;
      resetAt = now + windowMs;
    }
    count += 1;
    return count <= max;
  };
}

function toAckError(err) {
  if (err instanceof AppError) return { code: err.code, message: err.message, details: err.details };
  logger.error('Erreur socket', { error: err?.message, stack: err?.stack });
  return { code: 'INTERNAL_ERROR', message: 'Erreur interne du serveur' };
}

/**
 * Enveloppe un gestionnaire : validation zod, limite de débit, accusé
 * { ok: true, ...data } ou { ok: false, error }. L'accusé est facultatif.
 */
function handler(socket, { schema, limiter }, fn) {
  return async (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      if (limiter && !limiter()) throw new AppError(429, 'RATE_LIMITED', 'Trop de messages, ralentissez');
      let data = payload ?? {};
      if (schema) {
        const parsed = schema.safeParse(data);
        if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Données invalides', formatZodIssues(parsed.error));
        data = parsed.data;
      }
      reply({ ok: true, ...((await fn(data)) ?? {}) });
    } catch (err) {
      reply({ ok: false, error: toAckError(err) });
    }
  };
}

async function broadcastPresence(userId, event, payload) {
  try {
    const contacts = await listContactIds(userId);
    emitToUsers(contacts, event, payload);
  } catch (err) {
    logger.warn('Diffusion de présence impossible', { error: err.message });
  }
}

export async function initSockets(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: env.corsOrigins.includes('*') ? true : env.corsOrigins, credentials: true },
    // Réseaux mobiles : tolérer des pertes de paquets avant de déclarer la déconnexion
    pingInterval: 25_000,
    pingTimeout: 20_000,
    maxHttpBufferSize: 1e5,
  });

  if (env.SOCKET_REDIS_ADAPTER) {
    const pub = duplicateRedis();
    const sub = duplicateRedis();
    if (pub && sub) {
      const { createAdapter } = await import('@socket.io/redis-adapter');
      io.adapter(createAdapter(pub, sub));
      logger.info('Socket.IO : adaptateur Redis actif (multi-instance)');
    } else {
      logger.warn('SOCKET_REDIS_ADAPTER=true mais REDIS_URL est vide : adaptateur mémoire');
    }
  }

  // Authentification au handshake : io(url, { auth: { token } })
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(Object.assign(new Error('UNAUTHORIZED'), { data: { code: 'UNAUTHORIZED' } }));
    try {
      socket.data.user = verifyAccessToken(token);
      return next();
    } catch (err) {
      const code = err instanceof jwt.TokenExpiredError ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
      return next(Object.assign(new Error(code), { data: { code } }));
    }
  });

  io.on('connection', async (socket) => {
    const user = socket.data.user;
    // Conversations rejointes par ce socket (évite une requête SQL par frappe clavier)
    const joined = new Set();
    const sendLimiter = socketLimiter(20, 10_000);
    const typingLimiter = socketLimiter(30, 10_000);

    socket.join(userRoom(user.id));
    const heartbeat = setInterval(() => presence.heartbeat(user.id), presence.HEARTBEAT_MS);

    socket.on('conversation:join', handler(socket, { schema: conversationRefSchema }, async ({ conversationId }) => {
      await conversations.assertParticipant(conversationId, user.id);
      joined.add(conversationId);
      socket.join(conversationRoom(conversationId));
    }));

    socket.on('conversation:leave', handler(socket, { schema: conversationRefSchema }, async ({ conversationId }) => {
      joined.delete(conversationId);
      socket.leave(conversationRoom(conversationId));
    }));

    socket.on('message:send', handler(socket, { limiter: sendLimiter }, async (payload) => {
      const { conversationId, ...rest } = payload;
      const ref = conversationRefSchema.safeParse({ conversationId });
      const body = sendMessageSchema.safeParse(rest);
      if (!ref.success || !body.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Données invalides', formatZodIssues((ref.success ? body : ref).error));
      }
      const { message, duplicate } = await conversations.sendMessage(user, conversationId, body.data);
      return { message, duplicate };
    }));

    socket.on('message:delivered', handler(socket, { schema: deliveredSchema }, async (data) => {
      return conversations.markDelivered(user.id, data);
    }));

    socket.on('message:read', handler(socket, { schema: readSchema.extend(conversationRefSchema.shape) }, async ({ conversationId, upToSeq }) => {
      return conversations.markRead(user.id, conversationId, upToSeq);
    }));

    const typing = (event) => handler(socket, { schema: conversationRefSchema, limiter: typingLimiter }, async ({ conversationId }) => {
      if (!joined.has(conversationId)) throw new AppError(403, 'NOT_JOINED', 'Rejoignez la conversation d’abord');
      socket.to(conversationRoom(conversationId)).emit(event, { conversationId, userId: user.id });
    });
    socket.on('typing:start', typing('typing:start'));
    socket.on('typing:stop', typing('typing:stop'));

    socket.on('presence:query', handler(socket, { schema: presenceQuerySchema }, async ({ userIds }) => {
      return { presence: await presence.getPresence(userIds) };
    }));

    // Écouteurs enregistrés de façon synchrone AVANT toute attente : aucun
    // événement client ni « disconnect » précoce ne peut être manqué.
    // La déconnexion attend la fin de l'enregistrement de présence.
    const connected = presence.connect(user.id).catch(() => false);

    socket.on('disconnect', async () => {
      clearInterval(heartbeat);
      // La saisie en cours s'arrête avec la connexion
      for (const conversationId of joined) {
        socket.to(conversationRoom(conversationId)).emit('typing:stop', { conversationId, userId: user.id });
      }
      await connected;
      const lastSeenAt = await presence.disconnect(user.id);
      if (lastSeenAt) broadcastPresence(user.id, 'user:offline', { userId: user.id, lastSeenAt });
    });

    if (await connected) broadcastPresence(user.id, 'user:online', { userId: user.id });
    // L'appareil est en ligne : tout ce qui l'attendait est « distribué »
    conversations.markDelivered(user.id).catch((err) => logger.warn('markDelivered à la connexion', { error: err.message }));
  });

  attachIo(io);
  return io;
}
