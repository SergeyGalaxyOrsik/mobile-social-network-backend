# API: пользователи, поиск, друзья, профиль, жалобы

Базовый URL приложения по умолчанию: `http://localhost:3000` (или ваш `PORT`). Префикс глобального API отсутствует, пути ниже указаны от корня.

Все перечисленные эндпоинты требуют заголовок авторизации:

`Authorization: Bearer <JWT>`

(Security scheme в Swagger: `JWT-auth`.)

---

## GET `/users/search`

**Назначение:** неточный поиск пользователей по `username` (расширение PostgreSQL `pg_trgm` + `ILIKE`).

### Query-параметры

| Параметр | Тип    | Обязательный | Описание                          |
| -------- | ------ | ------------ | --------------------------------- |
| `q`      | string | да           | Строка поиска, 1–100 символов     |
| `limit`  | int    | нет          | По умолчанию `20`, макс. `50`     |
| `offset` | int    | нет          | По умолчанию `0`                  |

### Успех: `200 OK`

```json
{
  "items": [
    {
      "user_id": "uuid",
      "username": "alex_river",
      "bio": "optional bio or null"
    }
  ]
}
```

Текущий пользователь в выдачу не попадает.

### Ошибки

| Код | Когда |
| --- | ----- |
| `400` | Пустой или невалидный query (`q` после trim пустой, `limit`/`offset` вне диапазона) |
| `401` | Нет или невалидный JWT |

---

## POST `/users/:targetUserId/friend-requests`

**Назначение:** отправить заявку в друзья пользователю `targetUserId` (UUID).

Тело запроса отсутствует.

### Успех: `201 Created`

**Обычная заявка (ожидает ответа адресата):**

```json
{
  "outcome": "pending",
  "request_id": "uuid-заявки"
}
```

**Взаимная заявка (у адресата уже была pending-заявка к вам):** дружба создаётся сразу, без второй pending-записи.

```json
{
  "outcome": "friends",
  "request_id": null
}
```

### Ошибки

| Код | Когда |
| --- | ----- |
| `400` | `targetUserId` совпадает с текущим пользователем |
| `401` | Нет или невалидный JWT |
| `404` | Пользователь с `targetUserId` не найден |
| `409` | Уже друзья, или уже есть активная (pending) заявка в том же направлении, или гонка вставки (уникальный индекс) |

---

## GET `/users/me/friend-requests/incoming`

**Назначение:** список входящих заявок со статусом `pending` (вам отправили).

### Query-параметры

| Параметр | Тип | Обязательный | Описание                      |
| -------- | --- | ------------ | ----------------------------- |
| `limit`  | int | нет          | По умолчанию `20`, макс. `50` |
| `offset` | int | нет          | По умолчанию `0`             |

### Успех: `200 OK`

```json
{
  "items": [
    {
      "request_id": "uuid",
      "peer_user_id": "uuid-отправителя",
      "peer_username": "their_name",
      "created_at": "2026-04-19T12:00:00.000Z"
    }
  ],
  "total": 1
}
```

### Ошибки

| Код | Когда |
| --- | ----- |
| `400` | Невалидная пагинация |
| `401` | Нет или невалидный JWT |

---

## GET `/users/me/friend-requests/outgoing`

**Назначение:** список исходящих заявок со статусом `pending` (вы отправили).

Формат ответа такой же, как у входящих (`items` + `total`), в каждом элементе `peer_*` относится к адресату заявки.

### Ошибки

Аналогично входящим (`400`, `401`).

---

## POST `/users/me/friend-requests/:requestId/accept`

**Назначение:** принять входящую заявку. В таблице `friends` добавляется нормализованная пара пользователей: `user_a_id` всегда меньше `user_b_id` (по UUID).

Тело запроса отсутствует.

### Успех: `204 No Content`

### Ошибки

| Код | Когда |
| --- | ----- |
| `401` | Нет или невалидный JWT |
| `404` | Заявка не найдена, не в статусе `pending`, или вы не являетесь `recipient_id` |

---

## POST `/users/me/friend-requests/:requestId/decline`

**Назначение:** отклонить входящую заявку. После отклонения в таблицу `follows` добавляется подписка **от исходного заявителя на вас** (`follower_id` = тот, кто просил в друзья, `following_id` = вы). Если такая подписка уже есть, дубликат игнорируется (`ON CONFLICT DO NOTHING`).

Тело запроса отсутствует.

### Успех: `204 No Content`

### Ошибки

| Код | Когда |
| --- | ----- |
| `401` | Нет или невалидный JWT |
| `404` | Заявка не найдена / не pending / не ваша |

---

## DELETE `/users/me/friend-requests/:requestId`

**Назначение:** отменить **исходящую** pending-заявку (вы были `requester_id`). Статус становится `cancelled`.

### Успех: `204 No Content`

### Ошибки

| Код | Когда |
| --- | ----- |
| `401` | Нет или невалидный JWT |
| `404` | Нет подходящей исходящей pending-заявки с этим `requestId` |

---

## GET `/users/:profileUserId/profile`

**Назначение:** профиль пользователя (поля из `profiles` + аватар) и его посты, видимые текущему зрителю согласно `visibility` (`public`, `followers`, `private`).

### Path

- `profileUserId` — UUID пользователя.

### Query-параметры

| Параметр | Тип | Обязательный | Описание                      |
| -------- | --- | ------------ | ----------------------------- |
| `limit`  | int | нет          | По умолчанию `20`, макс. `50` |
| `offset` | int | нет          | По умолчанию `0`             |

### Успех: `200 OK`

```json
{
  "user_id": "uuid",
  "username": "nick",
  "bio": null,
  "birth_date": "1999-01-15",
  "avatar": {
    "media_id": "uuid-or-null",
    "url": "https://.../public-url-or-null"
  },
  "relationship": "self",
  "posts": [],
  "posts_total": 0
}
```

Поле `relationship` (связь **текущего пользователя** с владельцем профиля):

| Значение                      | Смысл |
| ----------------------------- | ----- |
| `self`                        | Вы смотрите свой профиль |
| `friend`                      | Вы в друзьях (есть строка в `friends`) |
| `outgoing_friend_request`     | Вы отправили pending-заявку этому пользователю |
| `incoming_friend_request`     | Этот пользователь отправил pending-заявку вам |
| `following`                   | Вы подписаны на него (`follows`), но не друзья и нет активной заявки в приоритетных состояниях выше |
| `none`                        | Нет подписки/дружбы/заявок в смысле выше |

**Видимость постов в ленте профиля:**

- `public` — всем зрителям с JWT (в т.ч. чужой профиль).
- `private` — только если вы смотрите **свой** профиль (`profileUserId` = вы).
- `followers` — автор, подписчики (`follows`), и друзья (`friends`).

### Ошибки

| Код | Когда |
| --- | ----- |
| `400` | Невалидный UUID в path / query |
| `401` | Нет или невалидный JWT |
| `404` | Пользователь или профиль не найден |

---

## POST `/users/:reportedUserId/reports`

**Назначение:** пожаловаться на пользователя.

### Path

- `reportedUserId` — UUID пользователя-жертвы.

### Тело запроса (`application/json`)

```json
{
  "reason_code": "spam",
  "details": "Необязательное пояснение, до 2000 символов"
}
```

Допустимые `reason_code`:

`spam`, `harassment`, `hate`, `impersonation`, `nudity`, `scam`, `other`

### Успех: `201 Created`

```json
{
  "report_id": "uuid-жалобы"
}
```

### Ошибки

| Код | Когда |
| --- | ----- |
| `400` | Жалоба на себя, невалидный `reason_code`, слишком длинный `details` |
| `401` | Нет или невалидный JWT |
| `404` | Пользователь `reportedUserId` не существует |

---

## Связанное поведение постов

- Одиночный пост `GET /posts/:postId` и действия с вовлечённостью (реакции, комментарии) учитывают видимость `followers` так же: доступ есть у автора, подписчиков и друзей (см. `canViewerAccessPost` и таблицы `follows` / `friends`).

---

## Миграция БД

Схема добавляется файлами [`migrations/006_social_follows_friends_reports.sql`](../migrations/006_social_follows_friends_reports.sql) (исторически создаёт `user_reports`), [`migrations/012_moderation.sql`](../migrations/012_moderation.sql) (**`reports`**, **`report_reasons`**, перенос с `user_reports`), [`migrations/012_social_user_blocks.sql`](../migrations/012_social_user_blocks.sql) и [`migrations/013_blocks_consolidation_and_polymorphic_reports.sql`](../migrations/013_blocks_consolidation_and_polymorphic_reports.sql) (**`blocks`**, снятие `direct_user_blocks`): таблицы `follows`, `friend_requests`, `friends`, расширение `pg_trgm`, GIN-индекс по `profiles.username`.
