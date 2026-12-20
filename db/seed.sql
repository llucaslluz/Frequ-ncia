-- Usuário administrador inicial. TROQUE o e-mail antes de executar:
--   npx wrangler d1 execute frequencia-db --remote --file=db/seed.sql
-- Os demais usuários podem ser cadastrados pela tela Ajustes → Usuários.
INSERT OR IGNORE INTO users (id, email, name, role, ward_id)
VALUES ('u-admin', 'seu-email@exemplo.com', 'Administrador', 'admin', NULL);
