-- 002 : offres commerciales, vidéos, likes, commentaires
-- Les montants sont des entiers en unité mineure de la devise (XOF : francs).

CREATE TABLE IF NOT EXISTS offers (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type         text NOT NULL DEFAULT 'product'
               CHECK (type IN ('product', 'service', 'booking')),
  title        text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  description  text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  price_amount bigint NOT NULL CHECK (price_amount >= 0),
  currency     char(3) NOT NULL DEFAULT 'XOF' CHECK (currency ~ '^[A-Z]{3}$'),
  -- NULL = disponibilité illimitée (services, réservations sans quota)
  stock        integer CHECK (stock IS NULL OR stock >= 0),
  is_active    boolean NOT NULL DEFAULT true,
  category     text NOT NULL DEFAULT 'autre',
  city         text,
  district     text,
  image_url    text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS offers_merchant_idx ON offers (merchant_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS offers_browse_idx   ON offers (created_at DESC, id DESC) WHERE is_active;
CREATE INDEX IF NOT EXISTS offers_category_idx ON offers (category) WHERE is_active;
CREATE INDEX IF NOT EXISTS offers_city_idx     ON offers (lower(city)) WHERE is_active;

DROP TRIGGER IF EXISTS offers_set_updated_at ON offers;
CREATE TRIGGER offers_set_updated_at BEFORE UPDATE ON offers
  FOR EACH ROW EXECUTE FUNCTION koro_set_updated_at();

CREATE TABLE IF NOT EXISTS videos (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  caption          text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 500),
  video_url        text NOT NULL,
  poster_url       text,
  -- Variantes adaptatives : [{ "height": 360, "url": "..." }, ...]
  sources          jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sources) = 'array'),
  duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds BETWEEN 1 AND 600),
  category         text NOT NULL DEFAULT 'autre',
  city             text,
  district         text,
  -- Offre épinglée (une offre peut être épinglée sur plusieurs vidéos)
  offer_id         uuid REFERENCES offers (id) ON DELETE SET NULL,
  likes_count      integer NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  comments_count   integer NOT NULL DEFAULT 0 CHECK (comments_count >= 0),
  shares_count     integer NOT NULL DEFAULT 0 CHECK (shares_count >= 0),
  views_count      bigint  NOT NULL DEFAULT 0 CHECK (views_count >= 0),
  is_published     boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS videos_creator_idx  ON videos (creator_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS videos_recent_idx   ON videos (created_at DESC) WHERE is_published;
CREATE INDEX IF NOT EXISTS videos_city_idx     ON videos (lower(city), created_at DESC) WHERE is_published;
CREATE INDEX IF NOT EXISTS videos_category_idx ON videos (category, created_at DESC) WHERE is_published;
CREATE INDEX IF NOT EXISTS videos_offer_idx    ON videos (offer_id) WHERE offer_id IS NOT NULL;

DROP TRIGGER IF EXISTS videos_set_updated_at ON videos;
CREATE TRIGGER videos_set_updated_at BEFORE UPDATE ON videos
  FOR EACH ROW EXECUTE FUNCTION koro_set_updated_at();

CREATE TABLE IF NOT EXISTS video_likes (
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  video_id   uuid NOT NULL REFERENCES videos (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, video_id)
);

CREATE INDEX IF NOT EXISTS video_likes_video_idx ON video_likes (video_id);

CREATE TABLE IF NOT EXISTS video_comments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id   uuid NOT NULL REFERENCES videos (id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS video_comments_video_idx ON video_comments (video_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS video_comments_user_idx  ON video_comments (user_id);
