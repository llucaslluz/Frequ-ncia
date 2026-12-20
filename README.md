# Frequência · Estaca Pirituba

Aplicativo (PWA) para acompanhar a frequência das reuniões dominicais das cinco alas da Estaca Pirituba: **Freguesia do Ó, Jaraguá, Pirituba, São Domingos e Vista Verde**.

Instalável em Android, iPhone e computador, funciona sem internet (sincroniza depois) e é totalmente em português.

- **Produção:** guarda os números (presentes, batismos e apurações mensais) e, por decisão de 20/12/2026, a **lista de membros e a chamada por nome** de cada ala. Os nomes são vistos **somente** pelo bispado e pela secretaria da própria ala; a presidência da estaca vê apenas números; o administrador pode enviar a lista inicial, mas não a vê depois. Nomes são dados pessoais (LGPD): mantenha a lista só com quem frequenta a ala e tire quem sair.
- **Demonstração:** dados e nomes **fictícios**, guardados somente no aparelho. Nunca enviados ao servidor.

## Tecnologias (custo mensal R$ 0,00)

| Parte | Tecnologia | Plano gratuito |
|---|---|---|
| Interface | React 19, TypeScript, Vite, Tailwind CSS 4, Recharts, lucide-react | código aberto |
| PWA/offline | vite-plugin-pwa (Workbox) + fila local de envios | código aberto |
| PDF/CSV | jsPDF + jspdf-autotable (gerados no próprio aparelho) | código aberto |
| Servidor | Cloudflare Workers (API + arquivos do app) | Workers Free: 100 mil requisições/dia |
| Banco | Cloudflare D1 (SQLite) | 5 GB por conta; backups (Time Travel) de 7 dias |
| Login | Cloudflare Access (Zero Trust) | gratuito até 50 usuários |
| Código | GitHub | repositório privado gratuito |

O volume previsto (5 alas × 52 domingos × 3 anos ≈ 800 linhas) é minúsculo perto desses limites.

## Estrutura de pastas

```
frequencia/
├── src/                     Aplicativo React (telas, componentes, dados)
│   ├── pages/               Início, Histórico, Registrar, Relatórios, Ajustes, Chamada (demo)
│   ├── components/          Interface reutilizável, gráficos, ilustrações
│   ├── data/                Fontes de dados: demonstração (local) e produção (API + offline)
│   └── lib/export.ts        Exportação CSV e PDF
├── shared/                  Regras usadas pelo app E pelo servidor
│   ├── metrics.ts           Cálculos (médias, regularidade, tendência, alertas)
│   ├── permissions.ts       Quem vê e quem altera cada ala
│   ├── validation.ts        Validação de lançamentos e apurações
│   ├── retention.ts         Regra dos 3 anos + prazo de backup
│   └── dates.ts, wards.ts, types.ts, regularity.ts
├── worker/src/              Cloudflare Worker (API /api, autenticação, limpeza diária)
├── db/
│   ├── migrations/0001_init.sql   Criação do banco (tabelas, índices, restrições)
│   ├── seed.sql                   Primeiro administrador
│   └── maintenance.sql            Consultas úteis
├── tests/                   Testes automatizados (Vitest)
├── docs/                    Manual do usuário e guia de manutenção
├── public/icons/            Ícones do app
└── wrangler.jsonc           Configuração do Cloudflare
```

## Rodar no computador

Requisitos: Node.js 20 ou superior.

```bash
npm install
npm run dev            # abre http://localhost:5173 no modo demonstração
npm test               # roda os testes automatizados
```

Para testar também a API e o banco localmente:

```bash
cp .dev.vars.example .dev.vars          # ENVIRONMENT=development, DEV_USER_EMAIL e ADMIN_EMAIL com o seu e-mail
npx wrangler dev                        # http://localhost:8787 (gera o app, cria o banco local e as tabelas sozinho)
```

Versão de arquivo único para demonstração (abre direto no navegador, sem servidor):

```bash
npm run build:demo     # gera dist-demo/index.html
```

## Publicar gratuitamente (passo a passo, dá para fazer pelo celular)

Não é preciso instalar nada nem rodar comandos: o Cloudflare puxa o código do GitHub, gera o app, **cria o banco D1 sozinho** e o próprio Worker cria as tabelas no primeiro acesso.

1. **Conta gratuita:** crie em https://dash.cloudflare.com/sign-up
2. **Importar do GitHub:** *Workers & Pages → Create application → Import a repository → GitHub*, autorize o acesso ao repositório `frequencia` e toque em **Deploy** (deixe os comandos como vieram). O endereço será `https://frequencia.<sua-conta>.workers.dev`. Até configurar o login, o endereço abre só a demonstração.
3. **Login (Cloudflare Access):** no Worker *frequencia* → aba **Access** → *Protect this Worker behind Access* → **All traffic**. Na política, permita os e-mails da liderança (login por código enviado ao e-mail, sem senha). Se pedir para ativar o Zero Trust, escolha o plano **Free**.
4. **Copie dois valores:** o **Application Audience (AUD) Tag** do aplicativo criado (Zero Trust → Access → Applications → frequencia) e o **team domain** (Zero Trust → Settings, algo como `nome.cloudflareaccess.com`).
5. Preencha `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN` e `ADMIN_EMAIL` (o seu e-mail) no `wrangler.jsonc` e envie ao GitHub. O Cloudflare publica a nova versão sozinho.
6. Abra o endereço, entre com o e-mail de administrador (ele é cadastrado automaticamente no primeiro acesso) e cadastre os demais em **Ajustes → Usuários**. Cada e-mail cadastrado também precisa estar liberado na política do Access (passo 3).

Pelo terminal (alternativa): `npx wrangler login` e `npm run deploy`.

## Segurança e privacidade

- Login pelo **Cloudflare Access**; o servidor valida a assinatura do token (JWT), o *AUD*, o emissor e a validade.
- O e-mail precisa estar cadastrado na tabela `users`, com perfil e ala. **Todas as permissões são conferidas no servidor.**
- Proteção contra duplicidade em três camadas: tela, API (409) e banco (`UNIQUE (ward_id, date)`).
- Correções exigem motivo e usam controle de versão (ninguém sobrescreve a correção de outra pessoa sem perceber). Tudo fica na auditoria.
- Alterações exigem o cabeçalho `X-Requested-With` e a mesma origem (proteção CSRF).
- Histórico máximo de **3 anos**: a limpeza diária apaga o que passou do prazo **7 dias antes** de completar 3 anos, porque os backups do D1 guardam 7 dias (plano gratuito). Assim, nem as cópias de segurança passam de 3 anos. No plano pago (30 dias de backup), ajuste `BACKUP_RECOVERY_DAYS` para `30`.

Mais detalhes: [docs/MANUTENCAO.md](docs/MANUTENCAO.md) · Manual: [docs/MANUAL-DO-USUARIO.md](docs/MANUAL-DO-USUARIO.md)
