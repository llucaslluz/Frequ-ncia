-- Frequência · Estaca Pirituba · esquema inicial (Cloudflare D1 / SQLite)
-- Somente dados agregados. Nenhum dado pessoal de frequentadores é armazenado.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS wards (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
) WITHOUT ROWID;

INSERT OR IGNORE INTO wards (id, name) VALUES
  ('jaragua', 'Jaraguá'),
  ('sao-domingos', 'São Domingos'),
  ('vista-verde', 'Vista Verde'),
  ('freguesia-do-o', 'Freguesia do Ó'),
  ('pirituba', 'Pirituba');

-- Usuários da liderança (identificados pelo e-mail autenticado no Cloudflare Access).
CREATE TABLE IF NOT EXISTS users (
  id         TEXT PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name       TEXT NOT NULL DEFAULT '',
  role       TEXT NOT NULL CHECK (role IN ('admin', 'stake', 'bishopric', 'clerk')),
  ward_id    TEXT REFERENCES wards(id),
  active     INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (
    (role IN ('admin', 'stake') AND ward_id IS NULL) OR
    (role IN ('bishopric', 'clerk') AND ward_id IS NOT NULL)
  )
);

-- Lançamento semanal: um por ala e domingo (UNIQUE impede duplicidade).
CREATE TABLE IF NOT EXISTS meetings (
  id          TEXT PRIMARY KEY,
  ward_id     TEXT NOT NULL REFERENCES wards(id),
  date        TEXT NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND strftime('%w', date) = '0'),
  attendance  INTEGER NOT NULL CHECK (attendance BETWEEN 0 AND 2000),
  baptisms    INTEGER NOT NULL DEFAULT 0 CHECK (baptisms BETWEEN 0 AND 200),
  notes       TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 280),
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by  TEXT NOT NULL,
  -- Identificador da última operação; liga a auditoria à alteração na mesma transação.
  last_op     TEXT,
  UNIQUE (ward_id, date)
);
-- O índice UNIQUE (ward_id, date) já atende às consultas por ala; este atende às consultas por período e à limpeza.
CREATE INDEX IF NOT EXISTS idx_meetings_date ON meetings (date);

-- Apuração mensal de regularidade (agregada): distribution = {"4":90,"3":15,...}
CREATE TABLE IF NOT EXISTS regularity (
  ward_id         TEXT NOT NULL REFERENCES wards(id),
  month           TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  sundays         INTEGER NOT NULL CHECK (sundays BETWEEN 4 AND 5),
  distinct_people INTEGER NOT NULL CHECK (distinct_people >= 0),
  distribution    TEXT NOT NULL CHECK (json_valid(distribution)),
  source          TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'chamada')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by      TEXT NOT NULL,
  PRIMARY KEY (ward_id, month)
) WITHOUT ROWID;

-- Trilha de auditoria de criações, correções e exclusões.
CREATE TABLE IF NOT EXISTS audit_log (
  id         TEXT PRIMARY KEY,
  at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  user_email TEXT NOT NULL,
  action     TEXT NOT NULL CHECK (action IN ('criar', 'corrigir', 'excluir', 'apurar')),
  ward_id    TEXT NOT NULL REFERENCES wards(id),
  date       TEXT NOT NULL,
  before     TEXT,
  after      TEXT,
  reason     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_audit_ward_at ON audit_log (ward_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_date ON audit_log (date);
