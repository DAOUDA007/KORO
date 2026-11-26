// Point d'émission temps réel utilisé par les services. Les services ne
// connaissent pas Socket.IO : ils appellent ces fonctions après COMMIT.
// Sans serveur Socket.IO attaché (scripts, certains tests), ce sont des no-op.

let io = null;

export function attachIo(server) {
  io = server;
}

export function getIo() {
  return io;
}

export const userRoom = (userId) => `user:${userId}`;
export const conversationRoom = (conversationId) => `conv:${conversationId}`;

/**
 * Émet vers plusieurs rooms en un seul appel : Socket.IO déduplique, donc un
 * socket présent dans plusieurs de ces rooms ne reçoit l'événement qu'une fois.
 */
export function emitToRooms(rooms, event, payload) {
  if (!io || !rooms.length) return;
  io.to(rooms).emit(event, payload);
}

export function emitToUsers(userIds, event, payload) {
  emitToRooms(userIds.map(userRoom), event, payload);
}

/** Room de la conversation + rooms personnelles des participants (listes de discussions à jour). */
export function emitToConversation(conversationId, participantIds, event, payload) {
  emitToRooms([conversationRoom(conversationId), ...participantIds.map(userRoom)], event, payload);
}
