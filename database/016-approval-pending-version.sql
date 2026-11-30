-- Versão nova da aprovação sobe em "pending" enquanto o cliente continua vendo a versão publicada.
-- Na publicação, pending vira a versão atual e as prévias antigas são apagadas.
ALTER TABLE zangraf_album_shares ADD COLUMN IF NOT EXISTS pending jsonb;
CREATE INDEX IF NOT EXISTS zangraf_album_shares_user ON zangraf_album_shares(user_id);
