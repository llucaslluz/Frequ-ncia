-- Dois totais por domingo (decisão de 21/12/2026): a contagem (attendance) e o total da chamada por nome (name_count).
-- counted = 0 quando ainda não houve contagem: attendance repete o total por nome até alguém lançar a contagem.
ALTER TABLE meetings ADD COLUMN name_count INTEGER;
ALTER TABLE meetings ADD COLUMN counted INTEGER NOT NULL DEFAULT 1;

-- Conserto: antes, a chamada por nome substituía a contagem. Onde a última alteração veio da chamada,
-- o valor atual passa a ser o total por nome e a contagem volta ao que era antes da primeira chamada.
UPDATE meetings SET name_count = attendance
WHERE (SELECT a.reason FROM audit_log a WHERE a.ward_id = meetings.ward_id AND a.date = meetings.date ORDER BY a.at DESC LIMIT 1) = 'Atualizado pela chamada por nome';

UPDATE meetings SET version = version + 1, attendance = COALESCE((
  SELECT CAST(json_extract(a.before, '$.attendance') AS INTEGER) FROM audit_log a
  WHERE a.ward_id = meetings.ward_id AND a.date = meetings.date AND a.reason = 'Atualizado pela chamada por nome'
    AND a.at > COALESCE((SELECT MAX(b.at) FROM audit_log b WHERE b.ward_id = meetings.ward_id AND b.date = meetings.date AND b.reason <> 'Atualizado pela chamada por nome'), '')
  ORDER BY a.at ASC LIMIT 1), attendance)
WHERE name_count IS NOT NULL;
