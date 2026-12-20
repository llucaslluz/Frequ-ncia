# Guia de manutenção

## Arquitetura

```
Celular/computador (PWA React)
   │  modo demonstração → localStorage "freq:demo:*" (nunca sai do aparelho)
   │  modo produção     → fetch /api  (+ cópia local "freq:prod:*" e fila offline)
   ▼
Cloudflare Access (login por e-mail) ──► Cloudflare Worker
                                           ├─ /api/*  → worker/src/api.ts → D1 (SQLite)
                                           ├─ demais  → arquivos estáticos (dist/)
                                           └─ cron diário → limpeza de 3 anos
```

- **Uma única fonte de regras** (`shared/`): os mesmos cálculos, validações e permissões rodam no aparelho e no servidor.
- **Modo do app:** ao abrir, o app chama `/api/me`. Se o servidor responde, usa produção; senão, demonstração. Em Ajustes é possível alternar.
- **Offline:** leituras usam a última cópia; gravações vão para a fila (`freq:prod:outbox`) e são enviadas quando a internet volta (evento `online` ou botão "Sincronizar agora"). Se o servidor recusar (ex.: alguém lançou o mesmo domingo), o item é descartado e o usuário é avisado.

## API

| Método | Rota | Quem | Descrição |
|---|---|---|---|
| GET | /api/me | todos | Usuário atual |
| GET | /api/meetings?from&to&ward | todos (só alas visíveis) | Lançamentos |
| PUT | /api/meetings | admin, bispado, secretaria (própria ala) | Cria (sem `expectedVersion`) ou corrige (com `expectedVersion` + `reason`) |
| DELETE | /api/meetings/:id | idem | Exclui (exige `reason`) |
| GET/PUT | /api/regularity | idem | Apuração mensal agregada |
| GET | /api/members?ward= | bispado/secretaria da própria ala | Lista de membros |
| POST | /api/members | idem + administrador (recebe só `{added}`) | Incluir nomes (até 1000 por vez) |
| PATCH/DELETE | /api/members/:id | bispado/secretaria da ala | Renomear / tirar (apaga o histórico da pessoa) |
| GET/PUT | /api/marks | bispado/secretaria da ala | Chamada por nome (P/A) de um domingo; PUT substitui a chamada do dia |
| GET | /api/audit | todos (alas visíveis) | Trilha de alterações |
| GET/PUT | /api/users, DELETE /api/users/:id | admin | Usuários |

Respostas: 400 validação (`errors`), 401/403 acesso, 409 duplicidade (`existing`) ou conflito de versão.

## Indicadores

| Indicador | Cálculo |
|---|---|
| Presenças acumuladas | soma dos presentes no período |
| Média semanal | média dos domingos **completos** (na estaca, só domingos em que todas as alas lançaram) |
| Média mensal | média das médias semanais de cada mês |
| Média anual | média semanal dos domingos do ano |
| Pessoas diferentes / regularidade | **somente** da apuração mensal agregada (`regularity`). Sem apuração → "Não apurado". Não soma meses (a mesma pessoa vem em vários meses). |
| Tendência | regressão linear das médias mensais dos últimos 12 meses; variação de até ±3% = estabilidade |
| Alerta de pendência | domingos das últimas 8 semanas sem lançamento |
| Alerta de redução | média dos 4 últimos domingos ≥ 10% abaixo da média dos 8 anteriores |

O exemplo obrigatório (4 × 120 → 150 pessoas, 90/15/30/15, 60%/40%) é verificado em `tests/metrics.test.ts` e aparece em Relatórios.

## Tarefas comuns

- **Nova ala:** acrescente em `shared/wards.ts` (`WardId`, `WARDS`, `WARD_COLORS`) e crie uma migração `db/migrations/000N_...sql` com `INSERT INTO wards`, rode `npm run gen:migrations` e publique. O Worker aplica a migração sozinho.
- **Mudar prazo de guarda:** `RETENTION_YEARS` em `shared/retention.ts`; prazo de backup em `BACKUP_RECOVERY_DAYS` (wrangler.jsonc).
- **Backup manual:** `npx wrangler d1 export frequencia-db --remote --output=backup.sql`.
- **Restaurar a um minuto dos últimos 7 dias:** `npx wrangler d1 time-travel restore frequencia-db --timestamp=<ISO>`.
- **Ver erros do servidor:** `npx wrangler tail`.
- **Atualizar dependências:** `npm outdated`, `npm update`, depois `npm test` e `npm run build`.

## Testes

`npm test` roda: cálculos e exemplo obrigatório, regras de permissão/validação/retenção, API completa sobre um SQLite em memória (permissões, duplicidade, versão, auditoria, limpeza), dados de demonstração e telas (chamada interativa, registro, relatórios).

## Nomes e chamada por nome (migração 0002)

- Tabelas `members` e `attendance_marks` (`db/migrations/0002_members.sql`). Aplicada automaticamente pelo Worker (`worker/src/schema.ts`, versões registradas na tabela `app_schema`).
- Regra de acesso em `shared/permissions.ts` (`canSeeNames`, `canAddNames`), conferida no servidor em `worker/src/api.ts`.
- Pedidos de outra ala para um membro respondem 404 (não revelam que o nome existe).
- A exclusão automática diária também apaga chamadas com mais de 3 anos (menos o prazo de backup).
- Ao concluir a chamada, o app lança o total de presentes do domingo (ou corrige o lançamento existente, com motivo registrado).

## Migrações automáticas

- Os arquivos `db/migrations/*.sql` são embutidos no Worker por `npm run gen:migrations` (gera `worker/src/migrations.gen.ts`; um teste confere se está em dia).
- Na primeira requisição de cada instância, `ensureSchema` aplica as que faltam, cada uma numa transação junto com o registro em `app_schema`.
- Não use gatilhos (`BEGIN … END`) nas migrações: o divisor de comandos é simples.
- `ADMIN_EMAIL`: esse e-mail vira administrador automaticamente no primeiro acesso (se ainda não estiver cadastrado).
