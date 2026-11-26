import { withTransaction } from '../config/db.js';
import * as users from '../repositories/user.repository.js';
import * as follows from '../repositories/follow.repository.js';
import { badRequest, notFound } from '../utils/errors.js';
import { encodeCursor, decodeCursor, isTimeIdCursor } from '../utils/cursor.js';
import { reissueAccessToken } from './auth.service.js';

export async function getProfile(key, viewerId) {
  const profile = await users.findPublicByUsernameOrId(key, viewerId);
  if (!profile) throw notFound('Profil introuvable', 'USER_NOT_FOUND');
  return profile;
}

export async function updateMyProfile(userId, changes) {
  await users.updateProfile(userId, changes);
  return users.toSelfUser(await users.findSelfById(userId));
}

/** Un acheteur devient vendeur. Renvoie un access token portant le nouveau rôle. */
export async function becomeMerchant(userId) {
  const row = await users.findSelfById(userId);
  if (!row) throw notFound('Compte introuvable', 'USER_NOT_FOUND');
  if (row.role === 'buyer') await users.setRole(userId, 'creator_merchant');
  const user = users.toSelfUser(await users.findSelfById(userId));
  return { user, accessToken: reissueAccessToken(user) };
}

export async function follow(followerId, followeeId) {
  if (followerId === followeeId) throw badRequest('Vous ne pouvez pas vous suivre vous-même', undefined, 'SELF_FOLLOW');
  if (!(await users.isActiveUser(followeeId))) throw notFound('Profil introuvable', 'USER_NOT_FOUND');
  await withTransaction(async (client) => {
    if (await follows.insertFollow(followerId, followeeId, client)) {
      await follows.adjustFollowCounters(followerId, followeeId, 1, client);
    }
  });
  return { following: true };
}

export async function unfollow(followerId, followeeId) {
  await withTransaction(async (client) => {
    if (await follows.deleteFollow(followerId, followeeId, client)) {
      await follows.adjustFollowCounters(followerId, followeeId, -1, client);
    }
  });
  return { following: false };
}

export async function listFollowers(userId, { limit, cursor }) {
  const decoded = decodeCursor(cursor, isTimeIdCursor);
  const rows = await follows.listFollowers(userId, { limit, cursor: decoded });
  const hasMore = rows.length > limit;
  const items = (hasMore ? rows.slice(0, limit) : rows).map(({ cursorT, ...rest }) => rest);
  const last = rows[items.length - 1];
  return { items, nextCursor: hasMore ? encodeCursor({ t: last.cursorT, id: last.id }) : null };
}
