-- Consultas úteis de manutenção (execute com: npx wrangler d1 execute frequencia-db --remote --command "...")

-- Domingos lançados por ala no ano corrente
SELECT ward_id, COUNT(*) AS domingos, SUM(attendance) AS presencas
FROM meetings WHERE date >= strftime('%Y-01-01', 'now') GROUP BY ward_id;

-- Registro mais antigo guardado (deve ser menor que 3 anos)
SELECT MIN(date) AS mais_antigo FROM meetings;

-- Limpeza manual equivalente à automática (3 anos menos 7 dias de backup):
-- DELETE FROM meetings   WHERE date < date('now', '-3 years', '+7 days');
-- DELETE FROM regularity WHERE month || '-01' < date('now', '-3 years', '+7 days', 'start of month', '-1 month');
-- DELETE FROM audit_log  WHERE date < date('now', '-3 years', '+7 days');
