-- Reference DDL (SQLAlchemy create_all also applies this shape)

CREATE TYPE activation_status AS ENUM ('pending', 'credited', 'rejected');

CREATE TABLE users (
  tg_id BIGINT PRIMARY KEY,
  phone VARCHAR(32) UNIQUE,
  username VARCHAR(64),
  has_photo BOOLEAN DEFAULT FALSE,
  club_login VARCHAR(128),
  first_seen_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE promocodes (
  id SERIAL PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  campaign_id VARCHAR(64),
  reward_points INT NOT NULL,
  max_uses INT NOT NULL,
  used_count INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  require_channel BOOLEAN DEFAULT TRUE,
  only_new BOOLEAN DEFAULT FALSE,
  strict_accounts BOOLEAN DEFAULT FALSE,
  active BOOLEAN DEFAULT TRUE,
  description TEXT,
  channel_message_id BIGINT,
  created_by BIGINT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE activations (
  id SERIAL PRIMARY KEY,
  ticket VARCHAR(16) NOT NULL UNIQUE,
  promo_id INT NOT NULL REFERENCES promocodes(id),
  campaign_id VARCHAR(64),
  tg_id BIGINT NOT NULL REFERENCES users(tg_id),
  phone VARCHAR(32) NOT NULL,
  device_hash VARCHAR(128),
  ip VARCHAR(64),
  status activation_status NOT NULL DEFAULT 'pending',
  reward_points INT NOT NULL,
  credited_by BIGINT,
  credited_at TIMESTAMPTZ,
  reject_reason VARCHAR(256),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_activation_promo_phone UNIQUE (promo_id, phone),
  CONSTRAINT uq_activation_promo_tg UNIQUE (promo_id, tg_id)
);

CREATE INDEX ix_activations_status ON activations(status);
CREATE INDEX ix_activations_campaign_phone ON activations(campaign_id, phone);

CREATE TABLE device_logs (
  id SERIAL PRIMARY KEY,
  promo_id INT NOT NULL REFERENCES promocodes(id),
  tg_id BIGINT NOT NULL,
  device_hash VARCHAR(128),
  ip VARCHAR(64),
  user_agent VARCHAR(512),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX ix_device_promo_hash ON device_logs(promo_id, device_hash);
CREATE INDEX ix_device_promo_ip ON device_logs(promo_id, ip);

CREATE TABLE admin_actions (
  id SERIAL PRIMARY KEY,
  admin_tg_id BIGINT NOT NULL,
  action VARCHAR(64) NOT NULL,
  payload TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);