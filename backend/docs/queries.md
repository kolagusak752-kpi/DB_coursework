# Запити

Тут описані аналітичні запити (по одному від кожного, хто вже їх зробив) і
коротко прості вибірки. Аналітика написана на чистому SQL через
`prisma.$queryRaw`: Prisma API не вміє CTE і віконні функції. Значення
(наприклад, `${minApplications}`) Prisma передає в базу окремими параметрами,
а не вклеює в текст запиту, тому SQL-ін'єкції тут неможливі.

Обидва аналітичні запити покриті тестами з набором даних, для якого
результат пораховано вручну: `tests/integration/teams/team-analytics.spec.ts`
і `tests/integration/tournaments/tournament-analytics.spec.ts`.

---

## Запит 1: Рейтинг команд за активністю та перемогами

**Автор:** Єгор
**Де в коді:** `TeamsRepository.getTeamActivityAnalytics`
**Маршрут:** `GET /teams/analytics/activity?min_applications=1`

### Бізнес-питання

Які команди найактивніші й найуспішніші на платформі? Скільки заявок вони
подають, у скільки турнірів їх реально беруть, скільки зустрічей вони
зіграли і який у них відсоток перемог?

Це можна показувати як загальний рейтинг команд, а організаторам він
допомагає зрозуміти, кого запрошувати на турніри.

### SQL

```sql
WITH team_stats AS (
  SELECT
    tm.id                                                       AS team_id,
    tm.name,
    COUNT(DISTINCT ta.id)                                       AS applications_total,
    COUNT(DISTINCT ta.id) FILTER (WHERE ta.status = 'accepted') AS applications_accepted,
    COUNT(e.id)                                                 AS encounters_played,
    COUNT(e.id) FILTER (WHERE ep.is_winner)                     AS encounters_won
  FROM "team" tm
  JOIN "tournament_application" ta     ON ta.team_id = tm.id
  JOIN "tournament" t                  ON t.id = ta.tournament_id
  LEFT JOIN "encounter_participant" ep ON ep.tournament_application_id = ta.id
  LEFT JOIN "encounter" e              ON e.id = ep.encounter_id AND e.status = 'finished'
  WHERE t.status != 'deleted'
  GROUP BY tm.id, tm.name
  HAVING COUNT(DISTINCT ta.id) >= $1          -- min_applications
)
SELECT
  team_id,
  name,
  applications_total::int    AS applications_total,
  applications_accepted::int AS applications_accepted,
  encounters_played::int     AS encounters_played,
  encounters_won::int        AS encounters_won,
  ROUND(100.0 * encounters_won / NULLIF(encounters_played, 0), 2)::float8 AS win_rate,
  RANK() OVER (ORDER BY encounters_won DESC, applications_accepted DESC)::int AS team_rank
FROM team_stats
ORDER BY team_rank, name;
```

### Пояснення

- **5 таблиць через JOIN:** команда → її заявки → турніри заявок → участь у
  зустрічах → самі зустрічі.
- Турніри зі статусом `deleted` відкидаються: видалений турнір не повинен
  впливати на рейтинг.
- **`LEFT JOIN` для зустрічей**, бо команда могла подати заявку, але ще не
  зіграти жодної зустрічі. Зі звичайним `JOIN` така команда просто зникла б
  із рейтингу.
- **Умова `e.status = 'finished'` стоїть в `ON`, а не в `WHERE`.** Якби вона
  була у `WHERE`, вона відкинула б рядки, де зустрічі немає (`e.status` там
  `NULL`), і `LEFT JOIN` знову став би звичайним. А так незіграні зустрічі
  просто дають `NULL` в `e.id`, і `COUNT(e.id)` їх не рахує.
- **`COUNT(DISTINCT ta.id)`**, а не `COUNT(ta.id)`: після приєднання
  зустрічей одна заявка повторюється стільки разів, скільки в неї зустрічей.
  Без `DISTINCT` заявка з трьома зустрічами порахувалася б тричі.
- **`FILTER (WHERE ...)`** дозволяє в одному проході порахувати і всі заявки,
  і лише прийняті, і всі зустрічі, і лише виграні, без окремих підзапитів.
- **`HAVING`** відсікає команди з малою кількістю заявок (параметр
  `min_applications`). Він стоїть у `HAVING`, а не у `WHERE`, бо фільтрує
  вже порахований агрегат.
- **CTE `team_stats`** спочатку рахує «сирі» числа, а зовнішній запит уже
  будує з них відсоток перемог і рейтинг. Так легше читати.
- **`NULLIF(encounters_played, 0)`** захищає від ділення на нуль: якщо
  команда ще не грала, `win_rate` буде `NULL`, а не помилка.
- **`RANK()`**: команди з однаковими показниками ділять місце, а наступне
  місце пропускається (1, 1, 3). Сортуємо спочатку за перемогами, при рівності
  за кількістю прийнятих заявок.
- `::int` і `::float8` потрібні, бо `COUNT` у PostgreSQL повертає `bigint`,
  а він приходить у JavaScript рядком. Після приведення у відповіді звичайні
  числа.

### Приклад виводу

| team_id | name | applications_total | applications_accepted | encounters_played | encounters_won | win_rate | team_rank |
|---|---|---|---|---|---|---|---|
| 3f2a… | Navi | 2 | 2 | 2 | 1 | 50 | 1 |
| 9c41… | Spirit | 2 | 2 | 2 | 1 | 50 | 1 |
| 07be… | Liquid | 1 | 0 | 0 | 0 | null | 3 |

Navi і Spirit виграли по одній зустрічі з однаковою кількістю прийнятих
заявок, тому обидві на першому місці, а Liquid одразу на третьому. У Liquid
заявку не прийняли і зустрічей немає, тому `win_rate` порожній.

---

## Запит 2: Статистика турнірів і рейтинг усередині гри

**Автор:** Микола
**Де в коді:** `TournamentsRepository.getTournamentsAnalytics`
**Маршрут:** `GET /tournaments/analytics`

### Бізнес-питання

Які турніри в кожній грі найпопулярніші? Скільки команд і гравців у них
реально бере участь і якого розміру зазвичай склади?

Організатор бачить, який його турнір зібрав найбільше учасників, і може
порівняти з іншими турнірами з тієї ж гри.

### SQL

```sql
WITH app_stats AS (
  SELECT
    ta.id,
    ta.tournament_id,
    COUNT(tam.user_id)::int AS players
  FROM "tournament_application" ta
  LEFT JOIN "tournament_application_member" tam
    ON tam.tournament_application_id = ta.id
  WHERE ta.status = 'accepted'
  GROUP BY ta.id, ta.tournament_id
)
SELECT
  t.id                     AS tournament_id,
  t.name                   AS title,
  g.game_name              AS game_name,
  COUNT(a.id)::int         AS accepted_teams,
  SUM(a.players)::int      AS total_players,
  ROUND(AVG(a.players), 1)::float AS avg_roster,
  MIN(a.players)::int      AS min_roster,
  MAX(a.players)::int      AS max_roster,
  DENSE_RANK() OVER (
    PARTITION BY g.id
    ORDER BY COUNT(a.id) DESC
  )::int                   AS rank_in_game
FROM "tournament" t
JOIN "game" g      ON g.id = t.game_id
JOIN app_stats a   ON a.tournament_id = t.id
WHERE t.status != 'deleted'
GROUP BY t.id, t.name, g.id, g.game_name
HAVING COUNT(a.id) >= 1
ORDER BY g.game_name ASC, rank_in_game ASC;
```

### Пояснення

- **CTE `app_stats`** спершу рахує, скільки гравців у кожній прийнятій
  заявці. Беруться лише `accepted`: заявки, що чекають розгляду чи відхилені,
  в турнірі не грають.
- **Дворівнева агрегація:** спочатку гравці групуються по заявках (у CTE),
  потім заявки по турнірах (в основному запиті). Одним `GROUP BY` порахувати
  «середній розмір складу» не вийде: треба спершу знати розмір кожного складу.
- **Агрегати:** `COUNT` (скільки команд), `SUM` (скільки гравців загалом),
  `AVG`, `MIN`, `MAX` (типовий, найменший і найбільший склад).
- **3 таблиці в основному запиті** (турнір, гра, CTE) і ще 2 всередині CTE.
- **`DENSE_RANK() OVER (PARTITION BY g.id ...)`** — рейтинг окремо всередині
  кожної гри: найпопулярніший турнір з CS2 і найпопулярніший з Dota отримують
  місце 1. `DENSE_RANK`, на відміну від `RANK`, не пропускає місця після
  нічиєї (1, 1, 2).
- Віконна функція стоїть разом з `GROUP BY`: вона виконується вже після
  групування, тож усередині неї можна використовувати `COUNT(a.id)`.
- Видалені турніри відкидаються в `WHERE`. Турніри без жодної прийнятої
  заявки не потрапляють у результат через `JOIN` з CTE.

### Приклад виводу

| tournament_id | title | game_name | accepted_teams | total_players | avg_roster | min_roster | max_roster | rank_in_game |
|---|---|---|---|---|---|---|---|---|
| a81c… | Major | CS2 | 2 | 4 | 2 | 1 | 3 | 1 |
| 5d0e… | Minor | CS2 | 1 | 2 | 2 | 2 | 2 | 2 |
| c2f7… | TI | Dota | 1 | 5 | 5 | 5 | 5 | 1 |

На Major з CS2 прийняли дві команди (на 3 і на 1 гравця), тому він перший
у своїй грі. TI — єдиний турнір з Dota з прийнятими заявками, тож у своїй
грі він теж перший.

---

## Прості запити

Ці вибірки зроблені через Prisma API. Нижче наведено SQL, який вони
по суті виконують.

Усі списки з пагінацією повертають сторінку і загальну кількість (`total`).
Обидва запити виконуються в одній транзакції з рівнем ізоляції
`REPEATABLE READ`, тобто бачать один і той самий знімок бази. Інакше між
двома запитами хтось міг би додати запис, і `total` не збігався б зі сторінкою.

### Пошук команд за назвою (Єгор)

`GET /teams?search=navi&page=1`

```sql
SELECT t.*, (SELECT COUNT(*) FROM team_member m
             WHERE m.team_id = t.id AND m.status = 'active') AS members
FROM team t
WHERE t.deleted_at IS NULL
  AND t.name ILIKE '%navi%'
ORDER BY t.created_at DESC
LIMIT 10 OFFSET 0;
```

Фільтр, пошук за шаблоном без урахування регістру, сортування, пагінація.
Розформовані команди не показуються.

### Склад команди (Єгор)

`GET /teams/:teamId/members?page=1`

```sql
SELECT m.*, u.id, u.nickname, u.name, u.avatar_url, r.role
FROM team_member m
JOIN "user" u ON u.id = m.user_id
LEFT JOIN team_member_role r ON r.team_member_id = m.id
WHERE m.team_id = $1 AND m.status = 'active'
ORDER BY m.joined_at ASC
LIMIT 10 OFFSET 0;
```

JOIN з користувачами, лише активні учасники, за датою вступу. Хеш пароля у
відповідь не потрапляє: поля користувача вибираються явно.

### Список турнірів (Микола)

`GET /tournaments?game_id=...&status=registration&page=1&limit=10`

```sql
SELECT t.*, g.*,
       (SELECT COUNT(*) FROM tournament_application a
        WHERE a.tournament_id = t.id AND a.status = 'accepted') AS accepted_teams
FROM tournament t
JOIN game g ON g.id = t.game_id
WHERE t.status != 'deleted'
  AND t.game_id = $1
  AND t.status = $2
ORDER BY t.start_at DESC
LIMIT 10 OFFSET 0;
```

Кілька необов'язкових фільтрів (гра, статус), сортування за датою старту,
розмір сторінки задається параметром `limit` (до 50).

### Заявки на турнір (Микола)

`GET /tournaments/:tournamentId/applications?status=accepted&page=1&limit=10`

```sql
SELECT a.*, tm.*, u.id, u.nickname, u.avatar_url
FROM tournament_application a
JOIN team tm ON tm.id = a.team_id
LEFT JOIN tournament_application_member am ON am.tournament_application_id = a.id
LEFT JOIN "user" u ON u.id = am.user_id
WHERE a.tournament_id = $1 AND a.status = $2
ORDER BY a.created_at DESC
LIMIT 10 OFFSET 0;
```

Заявки разом з командою і заявленими гравцями, з фільтром за статусом.
