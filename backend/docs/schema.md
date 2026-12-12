# База даних

У базі 14 таблиць. Схема описана в `prisma/schema.prisma`, але справжнє
джерело правди — SQL-міграції в `prisma/migrations/`: там є речі, яких Prisma
описати не вміє (наприклад, CHECK-обмеження).

## ER-діаграма

```mermaid
erDiagram
    user ||--o{ team_member : "входить у"
    user ||--o{ tournament : "організовує"
    user ||--o{ game_account : "має акаунт"
    user ||--o{ tournament_application_member : "заявлений у"
    user ||--o{ tournament_review : "залишає"
    user ||--o{ player_statistic : "має статистику"

    game ||--o{ game_account : "акаунти"
    game ||--o{ tournament : "турніри з гри"

    team ||--o{ team_member : "склад"
    team ||--o{ tournament_application : "подає"
    team_member ||--o{ team_member_role : "ролі"

    tournament ||--o{ tournament_application : "отримує"
    tournament ||--o{ tournament_review : "відгуки"
    tournament ||--o{ encounter : "зустрічі"

    tournament_application ||--o{ tournament_application_member : "гравці заявки"
    tournament_application ||--o{ encounter_participant : "грає в"
    tournament_application |o--o{ match : "перемагає в"

    encounter ||--o{ encounter_participant : "учасники"
    encounter ||--o{ match : "матчі"
    encounter |o--o{ encounter : "переможець іде в"

    match ||--o{ player_statistic : "статистика"

    user {
        uuid id PK
        varchar email UK
        varchar nickname UK
        text hashed_password
        user_status status
        timestamp deleted_at
    }
    game {
        uuid id PK
        varchar game_name UK
    }
    game_account {
        uuid user_id PK, FK
        uuid game_id PK, FK
        text game_account_id UK
    }
    team {
        uuid id PK
        varchar name UK
        smallint max_team_players
        team_status status
        timestamp updated_at
        timestamp deleted_at
    }
    team_member {
        uuid id PK
        uuid team_id FK
        uuid user_id FK
        team_member_status status
        timestamp joined_at
        timestamp leave_at
    }
    team_member_role {
        uuid id PK
        uuid team_member_id FK
        team_role role
    }
    tournament {
        uuid id PK
        uuid game_id FK
        uuid organizer_id FK
        varchar name
        smallint min_teams
        smallint max_teams
        smallint min_team_players
        smallint max_team_players
        decimal prize_pool
        tournament_status status
    }
    tournament_application {
        uuid id PK
        uuid tournament_id FK
        uuid team_id FK
        tournament_participant_status status
        timestamp created_at
    }
    tournament_application_member {
        uuid tournament_application_id PK, FK
        uuid user_id PK, FK
    }
    tournament_review {
        uuid id PK
        uuid user_id FK
        uuid tournament_id FK
        smallint rating
        varchar comment
    }
    encounter {
        uuid id PK
        uuid tournament_id FK
        uuid next_encounter_id FK
        varchar stage
        smallint max_matches
        encounter_status status
    }
    encounter_participant {
        uuid encounter_id PK, FK
        uuid tournament_application_id PK, FK
        boolean is_winner
    }
    match {
        uuid id PK
        uuid encounter_id FK
        smallint map_order
        uuid winner_tournament_application_id FK
    }
    player_statistic {
        uuid match_id PK, FK
        uuid user_id PK, FK
        smallint kills
        smallint deaths
        smallint assists
    }
```

## Як це читати

Головний ланцюжок такий: **користувач** вступає в **команду** → команда подає
**заявку на турнір** і вказує, хто з гравців гратиме → організатор схвалює
заявку → у турнірі проходять **зустрічі** між заявками → кожна зустріч
складається з **матчів** (наприклад, best of 3) → по кожному матчу пишеться
**статистика гравців**.

Зверніть увагу: у зустрічах і матчах бере участь саме **заявка**, а не
команда. Одна команда може грати в багатьох турнірах, щоразу іншим складом,
тому прив'язка до заявки однозначно каже, в якому турнірі і яким складом
команда грала.

## Перелічувані типи (ENUM)

| Тип | Значення |
|---|---|
| `user_status` | `active`, `deleted`, `banned` |
| `team_status` | `active`, `disbanded`, `deleted` |
| `team_member_status` | `active`, `left` (вийшов), `kicked` (виключили) |
| `team_role` | `player`, `captain` |
| `tournament_status` | `registration`, `registration_ended`, `ongoing`, `finished`, `deleted` |
| `tournament_participant_status` | `pending`, `accepted`, `rejected`, `deleted` (статус заявки) |
| `encounter_status` | `scheduled`, `ongoing`, `finished` |

## Таблиці

Скрізь, де первинний ключ `id`, це UUID, який генерує сама база
(`DEFAULT gen_random_uuid()`). Усі зовнішні ключі мають `ON UPDATE NO ACTION`
(первинні ключі в нас не змінюються), тому нижче вказано лише поведінку при
видаленні.

### Таблиця: `user`

Користувачі платформи: гравці й організатори турнірів.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| id | UUID | PRIMARY KEY | ідентифікатор |
| email | VARCHAR(100) | UNIQUE, NOT NULL | пошта, зберігається в нижньому регістрі |
| hashed_password | TEXT | NOT NULL | пароль, захешований bcrypt |
| nickname | VARCHAR(20) | UNIQUE, NOT NULL | ігровий нікнейм |
| name | VARCHAR(20) | NULL | справжнє ім'я |
| description | TEXT | NULL | опис профілю |
| avatar_url | TEXT | NULL | посилання на аватар |
| created_at | TIMESTAMP(6) | NOT NULL, DEFAULT now() | дата реєстрації |
| status | user_status | NOT NULL, DEFAULT 'active' | чи активний акаунт |
| deleted_at | TIMESTAMP(6) | NULL | коли акаунт видалено (soft delete) |

Індекси: `user_status_idx` на `status`, бо ми постійно перевіряємо, чи
користувач активний, і відфільтровуємо заблокованих.

Зв'язки: має членства в командах, організовані турніри, акаунти в іграх,
участь у заявках, відгуки, ігрову статистику.

### Таблиця: `game`

Довідник ігор (CS2, Dota 2 і т. д.).

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| id | UUID | PRIMARY KEY | ідентифікатор |
| game_name | VARCHAR(30) | UNIQUE, NOT NULL | назва гри |

### Таблиця: `game_account`

Акаунт користувача в конкретній грі (Steam ID тощо).

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| user_id | UUID | PK, FK → user (CASCADE) | власник |
| game_id | UUID | PK, FK → game (CASCADE) | гра |
| game_account_id | TEXT | UNIQUE, NOT NULL | id акаунта всередині гри |

Первинний ключ складений `(user_id, game_id)`: в одній грі в користувача
лише один акаунт. UNIQUE на `game_account_id` не дає двом людям прив'язати
один і той самий ігровий акаунт.

Індекси: `game_account_game_id_idx` на `game_id`. Складений PK починається
з `user_id`, тож для пошуку «всі акаунти в цій грі» потрібен окремий індекс.

### Таблиця: `team`

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| id | UUID | PRIMARY KEY | ідентифікатор |
| name | VARCHAR(20) | UNIQUE, NOT NULL | назва команди |
| avatar_url | TEXT | NULL | логотип |
| max_team_players | SMALLINT | NULL, CHECK (>= 1) | ліміт складу; NULL означає без ліміту |
| status | team_status | NOT NULL, DEFAULT 'active' | стан команди |
| created_at | TIMESTAMP(6) | NOT NULL, DEFAULT now() | дата створення |
| updated_at | TIMESTAMP(3) | NOT NULL, DEFAULT now() | час останньої зміни; працює як версія для оптимістичного блокування |
| deleted_at | TIMESTAMP(6) | NULL | коли команду видалено (soft delete) |

`updated_at` має точність до мілісекунд (`TIMESTAMP(3)`), а не мікросекунд,
як інші дати. Це зроблено навмисно: клієнт отримує версію в JSON, де точність
якраз до мілісекунд, і повертає її назад. Якби в базі були мікросекунди,
порівняння `updated_at = <версія клієнта>` ніколи б не спрацювало.

Зв'язки: склад (`team_member`), заявки на турніри.

### Таблиця: `team_member`

Членство гравця в команді. Запис не видаляється, коли гравець іде з
розформованої команди: змінюється статус і проставляється дата виходу, тож
історія складу зберігається.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| id | UUID | PRIMARY KEY | ідентифікатор |
| team_id | UUID | FK → team (CASCADE), NOT NULL | команда |
| user_id | UUID | FK → user (CASCADE), NOT NULL | гравець |
| joined_at | TIMESTAMP(6) | NOT NULL, DEFAULT now() | коли вступив |
| leave_at | TIMESTAMP(6) | NULL | коли вийшов |
| status | team_member_status | NOT NULL, DEFAULT 'active' | у складі чи ні |

Індекси: `team_member_team_id_status_idx` на `(team_id, status)`. Це
найчастіший запит модуля команд: «скільки активних гравців у команді»
(перевіряється при кожному додаванні) і «покажи активний склад».

### Таблиця: `team_member_role`

Ролі учасника в команді.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| id | UUID | PRIMARY KEY | ідентифікатор |
| team_member_id | UUID | FK → team_member (CASCADE), NOT NULL | учасник |
| role | team_role | NOT NULL | роль |

UNIQUE на `(team_member_id, role)`: одну й ту саму роль не можна видати
двічі. Ролі винесені в окрему таблицю, бо в одного учасника їх може бути
кілька (наприклад, капітан, який теж грає).

### Таблиця: `tournament`

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| id | UUID | PRIMARY KEY | ідентифікатор |
| game_id | UUID | FK → game (CASCADE), NOT NULL | з якої гри турнір |
| organizer_id | UUID | FK → user (CASCADE), NOT NULL | організатор |
| name | VARCHAR(30) | NOT NULL | назва |
| created_at | TIMESTAMP(6) | NOT NULL, DEFAULT now() | дата створення |
| start_at | TIMESTAMP(6) | NULL | дата старту |
| prize_pool | DECIMAL(10,2) | NULL, CHECK (>= 0) | призовий фонд |
| currency | VARCHAR(15) | NULL | валюта призового |
| min_teams | SMALLINT | NOT NULL | мінімум команд |
| max_teams | SMALLINT | NOT NULL | максимум команд |
| min_team_players | SMALLINT | NOT NULL | мінімум гравців у заявці |
| max_team_players | SMALLINT | NOT NULL | максимум гравців у заявці |
| status | tournament_status | NOT NULL, DEFAULT 'registration' | етап турніру |

CHECK-обмеження:
- `chk_tournament_teams_bounds`: `min_teams >= 2 AND max_teams >= min_teams`
  (турнір на одну команду не має сенсу);
- `chk_tournament_players_bounds`: `min_team_players >= 1 AND max_team_players >= min_team_players`;
- `chk_tournament_prize_pool`: `prize_pool >= 0`.

Гроші зберігаються в `DECIMAL`, а не в `FLOAT`, щоб не було похибок округлення.

Індекси: `tournament_organizer_id_idx` на `organizer_id`, для запиту
«турніри цього організатора».

### Таблиця: `tournament_application`

Заявка команди на турнір.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| id | UUID | PRIMARY KEY | ідентифікатор |
| tournament_id | UUID | FK → tournament (CASCADE), NOT NULL | турнір |
| team_id | UUID | FK → team (CASCADE), NOT NULL | команда |
| status | tournament_participant_status | NOT NULL, DEFAULT 'pending' | стан заявки |
| created_at | TIMESTAMP(6) | NOT NULL, DEFAULT now() | коли подана |

UNIQUE на `(tournament_id, team_id)`: команда може подати лише одну заявку
на турнір. Цей самий унікальний індекс прискорює запит «усі заявки турніру»,
бо починається з `tournament_id`.

### Таблиця: `tournament_application_member`

Хто саме з гравців заявлений на турнір.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| tournament_application_id | UUID | PK, FK → tournament_application (CASCADE) | заявка |
| user_id | UUID | PK, FK → user (CASCADE) | гравець |

Це не дублювання складу команди: у команді може бути 7 людей, а на турнір
5 на 5 заявляються лише п'ятеро. До того ж склад команди з часом змінюється,
а заявка має пам'ятати, хто грав саме тоді.

### Таблиця: `tournament_review`

Відгук користувача про турнір.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| id | UUID | PRIMARY KEY | ідентифікатор |
| user_id | UUID | FK → user (CASCADE), NOT NULL | автор |
| tournament_id | UUID | FK → tournament (CASCADE), NOT NULL | турнір |
| rating | SMALLINT | NOT NULL, CHECK (0..5) | оцінка |
| comment | VARCHAR(300) | NULL | текст відгуку |
| created_at | TIMESTAMP | NOT NULL, DEFAULT now() | дата |

UNIQUE на `(user_id, tournament_id)`: один відгук від людини на турнір.

Індекси: `tournament_review_tournament_id_idx`, щоб швидко діставати всі
відгуки турніру (унікальний індекс починається з `user_id` і тут не допоможе).

### Таблиця: `encounter`

Зустріч у турнірі (наприклад, чвертьфінал між двома командами).

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| id | UUID | PRIMARY KEY | ідентифікатор |
| tournament_id | UUID | FK → tournament (CASCADE), NOT NULL | турнір |
| stage | VARCHAR(15) | NOT NULL | стадія: `quarterfinal`, `final`, ... |
| next_encounter_id | UUID | NULL, FK → encounter (SET NULL) | куди проходить переможець |
| max_matches | SMALLINT | NOT NULL, CHECK (>= 1) | формат: 1 для BO1, 3 для BO3 |
| status | encounter_status | NOT NULL, DEFAULT 'scheduled' | стан зустрічі |

`next_encounter_id` посилається на цю ж таблицю, так будується турнірна
сітка: переможець чвертьфіналу йде в певний півфінал. CHECK
`chk_encounter_no_self_loop` (`next_encounter_id != id`) не дає зустрічі
посилатися на саму себе.

Індекси: `encounter_tournament_id_status_idx` на `(tournament_id, status)`,
для запитів «які зустрічі турніру ще не зіграні».

### Таблиця: `encounter_participant`

Хто грає в зустрічі і хто переміг.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| encounter_id | UUID | PK, FK → encounter (CASCADE) | зустріч |
| tournament_application_id | UUID | PK, FK → tournament_application (CASCADE) | учасник (заявка) |
| is_winner | BOOLEAN | NOT NULL, DEFAULT false | чи переміг |

### Таблиця: `match`

Окремий матч (карта) всередині зустрічі.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| id | UUID | PRIMARY KEY | ідентифікатор |
| match_game_id | TEXT | NOT NULL | id матчу в самій грі (для звірки результатів) |
| encounter_id | UUID | FK → encounter (CASCADE), NOT NULL | зустріч |
| map_order | SMALLINT | NOT NULL, CHECK (>= 1) | номер карти в зустрічі |
| winner_tournament_application_id | UUID | NULL, FK → tournament_application (SET NULL) | переможець матчу |

UNIQUE на `(encounter_id, map_order)`: у зустрічі не може бути двох
«других карт».

### Таблиця: `player_statistic`

Статистика гравця за матч.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| match_id | UUID | PK, FK → match (CASCADE) | матч |
| user_id | UUID | PK, FK → user (CASCADE) | гравець |
| kills | SMALLINT | NULL | вбивства |
| deaths | SMALLINT | NULL | смерті |
| assists | SMALLINT | NULL | допомоги |

CHECK `chk_player_statistic_non_negative`: усі три значення не від'ємні.

## Рішення щодо дизайну

### Чому така структура

Ми відштовхувалися від того, як реально проходять кіберспортивні турніри.
Найважливіше рішення: розділити **команду** і **заявку на турнір**.
Команда — це постійна сутність зі своїм складом, а заявка — це «команда в
конкретному турнірі з конкретним складом». Усе, що відбувається в турнірі
(зустрічі, матчі, переможці), прив'язане до заявки. Завдяки цьому історія
турнірів не ламається, коли команда змінює склад або розформовується.

### Нормалізація

Схема в третій нормальній формі:

- **1НФ.** Усі значення атомарні. Ролі учасника, гравці заявки, учасники
  зустрічі винесені в окремі таблиці, а не зберігаються списками в одному полі.
- **2НФ.** У таблицях зі складеним ключем (`game_account`,
  `tournament_application_member`, `encounter_participant`,
  `player_statistic`) кожне неключове поле залежить від усього ключа.
  Наприклад, `kills` належать саме парі «матч + гравець», а не окремо матчу
  чи гравцю.
- **3НФ.** Немає залежностей неключових полів від інших неключових. Назва гри
  не дублюється в турнірі, там лише `game_id`; нікнейм гравця не дублюється
  в складі команди, там лише `user_id`.

### Компроміси

- **ENUM замість окремих таблиць статусів.** Статусів мало, і вони майже не
  змінюються. ENUM простіший і одразу не дає записати неіснуючий статус.
  Мінус: додати нове значення можна лише міграцією (ми так і зробили з
  `registration_ended`).
- **М'яке видалення зроблено по-різному.** У команди крім ігрового статусу
  `disbanded` (розформована) є технічний `deleted` і дата `deleted_at`, яка
  фіксує час видалення. У турніру достатньо статусу `deleted` без `deleted_at`,
  оскільки дата видалення турніру нам ніде не потрібна.
- **Членство в команді не видаляється фізично.** При виході гравця або розформуванні 
  команди запис отримує статус `left`, при виключенні — `kicked`, і в обох випадках заповнюється `leave_at`. 
  Це зберігає історію змін складу і дозволяє тому самому гравцю за потреби вступити в команду повторно (тому в `team_member` окремий `id`, а не складений ключ `(team_id, user_id)`).
- **Переможець зберігається у двох місцях:** `is_winner` у зустрічі і
  `winner_tournament_application_id` у матчі. Це не дублювання: переможець
  зустрічі (BO3) і переможець окремої карти — різні речі.
- **Валюта — просто текст**, а не довідник валют. Для курсової цього достатньо.
- **UUID замість SERIAL.** Id не можна вгадати перебором, і їх можна
  генерувати незалежно. Ціна: ключ займає 16 байт замість 4.

### Стратегія індексування

PostgreSQL сам створює індекси лише для первинних ключів і UNIQUE. На
зовнішні ключі індекси автоматично **не** створюються, тож ми додали їх там,
де за цими полями реально шукаємо:

| Індекс | Для якого запиту |
|---|---|
| `team_member (team_id, status)` | активний склад команди і перевірка ліміту при додаванні гравця |
| `encounter (tournament_id, status)` | незіграні або завершені зустрічі турніру |
| `tournament (organizer_id)` | турніри організатора |
| `game_account (game_id)` | акаунти в конкретній грі |
| `tournament_review (tournament_id)` | відгуки турніру |
| `user (status)` | фільтрація активних користувачів |

Індекси, які вже є завдяки UNIQUE і які ми теж використовуємо для пошуку:
`team(name)`, `user(email)`, `user(nickname)`, `tournament_application
(tournament_id, team_id)` (на нього спираються вибірки заявок турніру),
`match (encounter_id, map_order)`.

У складених індексах першим іде поле, за яким фільтрують завжди (`team_id`,
`tournament_id`), а другим те, що уточнює (`status`). Тоді індекс працює і
для запитів лише за першим полем.
