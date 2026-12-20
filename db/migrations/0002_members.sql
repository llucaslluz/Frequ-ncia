-- Presença por nome (decisão de 20/12/2026): nomes dos membros e marcações de cada domingo.
-- Visível SOMENTE para o bispado e a secretaria da própria ala (regra conferida na API).

CREATE TABLE IF NOT EXISTS members (
  id         TEXT PRIMARY KEY,
  ward_id    TEXT NOT NULL REFERENCES wards(id),
  name       TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_members_ward ON members (ward_id, name);

-- Uma marcação por membro e domingo: 'P' presente, 'A' ausente. Sem linha = "não sei".
CREATE TABLE IF NOT EXISTS attendance_marks (
  member_id  TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  ward_id    TEXT NOT NULL REFERENCES wards(id),
  date       TEXT NOT NULL CHECK (strftime('%w', date) = '0'),
  status     TEXT NOT NULL CHECK (status IN ('P', 'A')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT NOT NULL,
  PRIMARY KEY (member_id, date)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_marks_ward_date ON attendance_marks (ward_id, date);
