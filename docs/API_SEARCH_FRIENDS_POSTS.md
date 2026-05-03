# API: поиск друзей и постов (фильтры, сортировка, нечёткий поиск)

Базовый URL по умолчанию: `http://localhost:3000` (или ваш `PORT`).

Нечёткий поиск реализован через расширение PostgreSQL **`pg_trgm`**: оператор `%` (похожесть) и функция **`similarity()`** для ранжирования, плюс **`ILIKE`** для подстрок.

---

## Друзья: `GET /users/me/friends`

- **Авторизация:** обязательный JWT (`Authorization: Bearer …`), как и остальные маршруты под `users` с гардом.
- **Swagger:** тег `users`.

### Назначение

Список **принятых друзей** текущего пользователя с опциональным текстовым поиском, фильтрами и сортировкой.

### Query-параметры

| Параметр | Тип | По умолчанию | Описание |
| --- | --- | --- | --- |
| `q` | string | — | Необязательно. Поиск по **нику**: `%` + `ILIKE`; по **био**: подстрока `ILIKE` (без trigram на био). |
| `sort` | enum | `username_asc` | `relevance`, `username_asc`, `username_desc`, `friendship_created_asc`, `friendship_created_desc`. При пустом `q` режим `relevance` эквивалентен сортировке по нику по возрастанию. |
| `username_prefix` | string | — | Необязательно. Префикс ника (только `a-zA-Z0-9_-`), фильтр `ILIKE prefix%`. |
| `friendship_created_after` | ISO 8601 | — | Дружба создана **≥** этого момента. |
| `friendship_created_before` | ISO 8601 | — | Дружба создана **&lt;** этого момента (строго раньше). |
| `limit` | int | 20 | 1…50 |
| `offset` | int | 0 | ≥ 0 |

### Ответ (`FriendsListResponseDto`)

- `items[]`: `user_id`, `username`, `bio`, `avatar` (`media_id`, `url`), `friendship_created_at` (ISO datetime).
- `total`: число строк, попавших под фильтры (до пагинации).

### Примеры

- Все друзья по алфавиту:  
  `GET /users/me/friends?sort=username_asc`
- Нечёткий поиск по нику «alex»:  
  `GET /users/me/friends?q=alex&sort=relevance`
- Друзья с ника на «jo», подружившиеся после даты:  
  `GET /users/me/friends?username_prefix=jo&friendship_created_after=2025-06-01T00:00:00.000Z`

---

## Посты: `GET /posts/search`

- **Авторизация:** опциональный JWT (`OptionalJwtAuthGuard`), как у `GET /posts/:postId`.
- **Swagger:** тег `posts`.

### Видимость

- **Без JWT:** только посты с `visibility = public`.
- **С JWT:**  
  - все **публичные**;  
  - **свои** посты (любая видимость);  
  - посты **`followers`**, если вы **подписаны** на автора или вы с ним **друзья** (та же идея, что в логике просмотра постов).

### Query-параметры

| Параметр | Тип | По умолчанию | Описание |
| --- | --- | --- | --- |
| `q` | string | — | Необязательно. Текст: `%` + `ILIKE` по полю `content`. Пусто — без текстового условия. |
| `sort` | enum | см. ниже | `relevance`, `created_at_desc`, `created_at_asc`, `likes_desc`, `comments_desc`. Если `sort` не передан: при непустом `q` — `relevance`, иначе — `created_at_desc`. |
| `author_user_id` | UUID | — | Только посты этого автора. |
| `visibility` | enum | — | Узкий фильтр: `public` \| `private` \| `followers`. Для `private` в выборку попадут в основном **ваши** посты (чужие приватные недоступны). |
| `limit` | int | 20 | 1…100 |
| `offset` | int | 0 | ≥ 0 |

### Ответ

Тот же контракт, что у ленты: **`FeedResponseDto`** — `items` (массив `PostResponseDto`) и `total`.

### Примеры

- Публичный нечёткий поиск по тексту (без входа):  
  `GET /posts/search?q=travel&sort=relevance`
- С JWT, только свои посты:  
  `GET /posts/search?author_user_id=<ваш_uuid>`
- Сортировка по лайкам:  
  `GET /posts/search?sort=likes_desc`

### Миграция БД

Для индекса по содержимому постов примените миграцию **`008_posts_content_trgm.sql`** (GIN `gin_trgm_ops` на `posts.content`).

---

## Сводка эндпоинтов

| Метод и путь | Назначение |
| --- | --- |
| `GET /users/me/friends` | Друзья: поиск (trgm + ILIKE), фильтры по префиксу ника и дате дружбы, сортировка |
| `GET /posts/search` | Посты: поиск по тексту (trgm + ILIKE), фильтры по автору и видимости, сортировка |

Уже существующий **`GET /users/search`** остаётся глобальным поиском **пользователей** по нику (не только друзей).
