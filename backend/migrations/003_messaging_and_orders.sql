-- 003 : conversations, participants, commandes, historique, messages

-- Conversation directe entre deux utilisateurs. user_a < user_b garantit
-- l'unicité d'une conversation par paire, quel que soit l'initiateur.
CREATE TABLE IF NOT EXISTS conversations (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a               uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  user_b               uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- Dernier contexte commercial ayant ouvert la discussion
  context_offer_id     uuid REFERENCES offers (id) ON DELETE SET NULL,
  context_video_id     uuid REFERENCES videos (id) ON DELETE SET NULL,
  last_message_at      timestamptz,
  last_message_preview text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (user_a < user_b),
  UNIQUE (user_a, user_b)
);

CREATE INDEX IF NOT EXISTS conversations_user_b_idx ON conversations (user_b);

CREATE TABLE IF NOT EXISTS conversation_participants (
  conversation_id uuid NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  unread_count    integer NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
  last_read_seq   bigint NOT NULL DEFAULT 0,
  joined_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS conversation_participants_user_idx ON conversation_participants (user_id);

CREATE TABLE IF NOT EXISTS orders (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id          uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  merchant_id       uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  offer_id          uuid NOT NULL REFERENCES offers (id) ON DELETE RESTRICT,
  conversation_id   uuid REFERENCES conversations (id) ON DELETE SET NULL,
  video_id          uuid REFERENCES videos (id) ON DELETE SET NULL,
  quantity          integer NOT NULL CHECK (quantity BETWEEN 1 AND 999),
  unit_price_amount bigint NOT NULL CHECK (unit_price_amount >= 0),
  total_amount      bigint NOT NULL CHECK (total_amount >= 0),
  currency          char(3) NOT NULL,
  -- Copie figée de l'offre au moment de la commande
  offer_snapshot    jsonb NOT NULL,
  note              text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  status            text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'accepted', 'in_progress', 'completed', 'cancelled')),
  stock_reserved    boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (buyer_id <> merchant_id),
  CHECK (total_amount = unit_price_amount * quantity)
);

CREATE INDEX IF NOT EXISTS orders_buyer_idx    ON orders (buyer_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS orders_merchant_idx ON orders (merchant_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS orders_status_idx   ON orders (merchant_id, status);
CREATE INDEX IF NOT EXISTS orders_offer_idx    ON orders (offer_id);

DROP TRIGGER IF EXISTS orders_set_updated_at ON orders;
CREATE TRIGGER orders_set_updated_at BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION koro_set_updated_at();

CREATE TABLE IF NOT EXISTS order_status_history (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id    uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  from_status text,
  to_status   text NOT NULL,
  changed_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  note        text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS order_status_history_order_idx ON order_status_history (order_id, id);

CREATE TABLE IF NOT EXISTS messages (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Ordre total et curseur de pagination
  seq              bigint GENERATED ALWAYS AS IDENTITY,
  conversation_id  uuid NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  -- NULL pour les messages système
  sender_id        uuid REFERENCES users (id) ON DELETE SET NULL,
  -- Identifiant généré par le client pour dédupliquer les renvois hors-ligne
  client_id        uuid,
  type             text NOT NULL DEFAULT 'text'
                   CHECK (type IN ('text', 'image', 'video', 'audio', 'offer', 'order', 'system')),
  body             text NOT NULL DEFAULT '' CHECK (char_length(body) <= 4000),
  media_url        text,
  media_duration   integer CHECK (media_duration IS NULL OR media_duration >= 0),
  offer_id         uuid REFERENCES offers (id) ON DELETE SET NULL,
  order_id         uuid REFERENCES orders (id) ON DELETE SET NULL,
  status           text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'delivered', 'read')),
  delivered_at     timestamptz,
  read_at          timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (type <> 'text' OR char_length(body) >= 1),
  CHECK (type NOT IN ('image', 'video', 'audio') OR media_url IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS messages_seq_uq       ON messages (seq);
CREATE INDEX        IF NOT EXISTS messages_conv_seq_idx ON messages (conversation_id, seq DESC);
CREATE UNIQUE INDEX IF NOT EXISTS messages_client_uq    ON messages (sender_id, client_id)
  WHERE client_id IS NOT NULL;
CREATE INDEX        IF NOT EXISTS messages_order_idx    ON messages (order_id) WHERE order_id IS NOT NULL;
