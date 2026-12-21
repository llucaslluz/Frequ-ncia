-- Visitantes da chamada (decisão de 21/12/2026): pessoas presentes que não estão na lista da ala.
-- 'conhecendo' = conhecendo a igreja; 'outra_estaca'; 'outra_ala' = membro de outra ala desta estaca; 'outro'.
-- Contam no total do domingo, mas ficam fora de "rodízio" e "não vieram".

CREATE TABLE IF NOT EXISTS visitors (
  id           TEXT PRIMARY KEY,
  ward_id      TEXT NOT NULL REFERENCES wards(id),
  date         TEXT NOT NULL CHECK (strftime('%w', date) = '0'),
  name         TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  kind         TEXT NOT NULL CHECK (kind IN ('conhecendo', 'outra_estaca', 'outra_ala', 'outro')),
  home_ward_id TEXT REFERENCES wards(id),
  member_id    TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_visitors_ward_date ON visitors (ward_id, date);
CREATE INDEX IF NOT EXISTS idx_visitors_home_date ON visitors (home_ward_id, date);
