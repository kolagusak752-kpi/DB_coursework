# Платформа кіберспортивних турнірів

Курсова робота з баз даних (КПІ). Це backend для сайту, де гравці збирають
команди і реєструються на турніри. Організатор створює турнір під конкретну
гру, команди подають заявки зі своїм складом, організатор їх схвалює, а потім
команди грають між собою зустрічі (кожна зустріч складається з кількох матчів,
по матчах збирається статистика гравців).

## Команда

| Учасник | Що робив |
|---|---|
| Микола | турніри та заявки на турніри, реєстрація користувача, початкове налаштування проєкту, Docker |
| Єгор | команди та склад команд, інфраструктура тестів |
| Ілля | зустрічі та матчі (в роботі) |

Детально, хто що зробив: [backend/docs/Contributions.md](backend/docs/Contributions.md).

## Технології

- **Мова:** TypeScript 5.9, Node.js 22
- **Фреймворк:** NestJS 11
- **ORM:** Prisma 7.10 (з драйвером `@prisma/adapter-pg`)
- **БД:** PostgreSQL 17
- **Тести:** Jest 30 + Supertest
- **Оточення:** Docker Compose

## Запуск

Усе, що стосується застосунку, лежить у папці `backend/`, тому всі команди
нижче виконуються з неї.

### Через Docker (найпростіше)

```bash
git clone https://github.com/kolagusak752-kpi/DB_coursework.git
cd DB_coursework/backend
docker compose up -d
```

Піднімуться:

| Сервіс | Що це | Адреса |
|---|---|---|
| `postgres` | основна БД, дані зберігаються у volume | `localhost:5432` |
| `app` | наш застосунок; при старті сам застосовує міграції | http://localhost:3000 |
| `pgadmin` | веб-інтерфейс, щоб подивитися на БД | http://localhost:8080 |
| `db_test` | окрема БД для тестів | `localhost:5433` |

### Локально, без контейнера застосунку

Цей варіант зручний під час розробки: сервер сам перезапускається після змін у коді.

1. Встановити залежності:
   ```bash
   npm install
   ```
2. Створити файл `backend/.env`:
   ```
   DATABASE_URL=postgresql://illyaDyadenchuk:illyaDyadenchuk123@localhost:5432/tournament_app?schema=public
   ```
3. Підняти лише базу:
   ```bash
   docker compose up -d postgres
   ```
4. Застосувати міграції і згенерувати Prisma-клієнт:
   ```bash
   npx prisma migrate deploy --config prisma7.config.ts
   npx prisma generate --config prisma7.config.ts
   ```
   Наш конфіг Prisma називається `prisma7.config.ts`, а не стандартно, тому
   `--config` потрібно вказувати завжди.
5. Запустити:
   ```bash
   npm run start:dev
   ```

Сервер запрацює на http://localhost:3000.

## Тести

Тести працюють з окремою базою `db_test`, основну БД вони не чіпають.

```bash
npm run test:db:up    # підняти тестову базу (якщо ще не запущена)
npm test              # усі тести
npm run test:unit     # лише модульні
npm run test:int      # лише інтеграційні
npm run test:cov      # усі тести + звіт про покриття
npm test -- tests/integration/teams      # лише один модуль
npm test -- tests/integration/teams/team-members.spec.ts   # один файл
```

## Структура проєкту

```
backend/
├── docker-compose.yml, Dockerfile
├── prisma/
│   ├── schema.prisma        опис таблиць для Prisma
│   └── migrations/          SQL-міграції (сюди ж додані CHECK-обмеження)
├── src/
│   ├── app/                 головний модуль і загальні налаштування
│   ├── prisma/              підключення до БД
│   ├── filters/             перетворення помилок БД на зрозумілі HTTP-відповіді
│   ├── users/               користувачі
│   ├── teams/               команди
│   ├── tournaments/         турніри і заявки
│   └── encounters/          зустрічі і матчі
├── tests/
│   ├── integration/         тести через HTTP на справжній БД, по файлу на сценарій
│   │   ├── teams/           team-creation.spec.ts, team-members.spec.ts, ...
│   │   └── tournaments/     application-creation.spec.ts, application-approval.spec.ts, ...
│   ├── unit/                тести логіки сервісів без БД
│   │   ├── teams/           teams.service.spec.ts
│   │   └── tournaments/     tournaments.service.spec.ts
│   └── global-setup.ts, load-env.ts   підключення до тестової БД і міграції
└── docs/
    ├── schema.md            опис бази даних і ER-діаграма
    ├── queries.md           аналітичні запити з поясненнями
    └── Contributions.md     хто що зробив
```

Кожен модуль у `src/` поділений однаково:

- `*.controller.ts` приймає HTTP-запити;
- `*.service.ts` містить бізнес-логіку і транзакції;
- `*.repository.ts` містить запити до БД;
- `dto/` описує, які дані очікуються на вході, і перевіряє їх.

## Приклади використання API

Усі id мають формат UUID. Якщо дані не пройшли перевірку, сервер відповідає
`400`, якщо чогось не знайдено, то `404`, а якщо дія суперечить поточному
стану (наприклад, склад команди вже повний), то `409` з поясненням у `message`.

### Зареєструвати користувача

```bash
curl -X POST http://localhost:3000/users/create \
  -H "Content-Type: application/json" \
  -d '{"email": "s1mple@mail.com", "password": "supersecret", "nickname": "s1mple"}'
```

### Створити команду

Користувач, який створює команду, автоматично стає її капітаном.

```bash
curl -X POST http://localhost:3000/teams/create \
  -H "Content-Type: application/json" \
  -d '{"captain_id": "<id користувача>", "name": "Navi", "max_team_players": 5}'
```

```json
{
  "id": "6f1c...",
  "name": "Navi",
  "max_team_players": 5,
  "status": "active",
  "updated_at": "2026-12-11T18:20:31.412Z",
  "team_member": [
    {
      "user": { "id": "...", "nickname": "s1mple", "avatar_url": null },
      "team_member_role": [{ "role": "captain" }]
    }
  ]
}
```

### Додати гравця в команду

```bash
curl -X POST http://localhost:3000/teams/<id команди>/members \
  -H "Content-Type: application/json" \
  -d '{"user_id": "<id гравця>"}'
```

### Змінити команду

У запиті треба передати `updated_at`, який ви отримали разом з командою.
Якщо хтось встиг змінити команду раніше, сервер відповість `409`, і зміни
не застосуються. Так два редактори не перезаписують зміни один одного.

```bash
curl -X PATCH http://localhost:3000/teams/<id команди> \
  -H "Content-Type: application/json" \
  -d '{"updated_at": "2026-12-11T18:20:31.412Z", "name": "Navi Junior"}'
```

### Подати заявку на турнір

```bash
curl -X POST http://localhost:3000/tournaments/applications \
  -H "Content-Type: application/json" \
  -d '{"tournament_id": "<id турніру>", "team_id": "<id команди>", "member_ids": ["<id гравця 1>", "<id гравця 2>"]}'
```

### Схвалити заявку

Коли схвалюється заявка на останнє вільне місце, реєстрація на турнір
закривається автоматично.

```bash
curl -X PATCH http://localhost:3000/tournaments/applications/<id заявки>/approve
```

### Списки та пошук

```bash
curl "http://localhost:3000/teams?search=navi&page=1"
curl "http://localhost:3000/tournaments?status=registration&page=1&limit=10"
curl "http://localhost:3000/tournaments/<id турніру>/applications?status=accepted"
```

### Аналітика

```bash
curl "http://localhost:3000/teams/analytics/activity?min_applications=2"
curl "http://localhost:3000/tournaments/analytics"
```

Що саме рахують ці запити: [backend/docs/queries.md](backend/docs/queries.md).

### Усі маршрути

| Метод | Маршрут | Що робить |
|---|---|---|
| POST | `/users/create` | реєстрація користувача |
| POST | `/teams/create` | створення команди з капітаном |
| GET | `/teams?search=&page=` | пошук команд за назвою |
| GET | `/teams/:teamId/members?page=` | склад команди |
| PATCH | `/teams/:teamId` | зміна команди |
| POST | `/teams/:teamId/members` | додати гравця |
| DELETE | `/teams/:teamId/members/:userId` | виключити гравця |
| DELETE | `/teams/:teamId` | розформувати команду |
| GET | `/teams/analytics/activity?min_applications=` | рейтинг команд |
| GET | `/tournaments?game_id=&status=&page=&limit=` | список турнірів |
| GET | `/tournaments/:tournamentId` | турнір разом із заявками |
| GET | `/tournaments/:tournamentId/applications?status=&page=&limit=` | заявки на турнір |
| DELETE | `/tournaments/:tournamentId` | видалити турнір |
| POST | `/tournaments/applications` | подати заявку |
| PATCH | `/tournaments/applications/:applicationId/approve` | схвалити заявку |
| DELETE | `/tournaments/applications/:applicationId` | відкликати заявку |
| GET | `/tournaments/analytics` | статистика турнірів по іграх |
