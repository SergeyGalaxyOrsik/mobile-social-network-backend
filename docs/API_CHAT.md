# Личный чат (direct): REST и WebSocket

Описание для клиентов: **аутентификация**, **список диалогов**, **сообщения**, **медиа**, **блокировки**, **сокет-события**. Детали полей см. в Swagger (`/docs`, тег `chat`).

## Общие правила

| Условие | Поведение |
| ------- | --------- |
| Участники | Только **взаимные друзья** (таблица `friends`). |
| Блокировка | Если **кто-то из пары** заблокировал другого (таблица **`blocks`**), **оба** не могут писать и открывать чат: REST вернёт **403**, сокет — ошибку. |
| Заголовок REST | `Authorization: Bearer <JWT>` |
| WebSocket | Namespace **`/chat`**, тот же JWT: `auth: { token: "<JWT>" }` или заголовок handshake `Authorization: Bearer <JWT>`. |

База: примените миграции `009_direct_chat.sql`, `010_direct_chat_blocks_and_media.sql` (создаёт legacy `direct_user_blocks`, переносится в **`blocks`** миграцией **013**), `012_social_user_blocks.sql`, **`013_blocks_consolidation_and_polymorphic_reports.sql`**.

---

## Медиа (фото и видео)

1. Загрузите файл через существующий поток **multipart** API модуля `media` (`POST /media/...` — см. Swagger), доведите статус до **`ready`**.
2. В сообщении передайте массив **`media_ids`** (UUID готовых объектов). Допускаются только MIME **`image/*`** и **`video/*`**, владелец медиа должен совпадать с отправителем.
3. Текст **`body`** опционален: может быть подпись к медиа; для сообщения **только из текста** `body` обязателен. До **10** вложений на сообщение.

В ответах сообщений поле **`media`** — массив `{ media_id, url, content_type }` (`url` — публичная ссылка на объект в хранилище).

---

## REST

### Список диалогов

| Метод | Путь | Назначение |
| ----- | ---- | ---------- |
| `GET` | `/chat/direct/conversations` | Все **личные** чаты с друзьями (заблокированные скрыты). |

Query: `limit` (1–50, по умолчанию 20), `offset` (по умолчанию 0).

Ответ: `items[]` с полями `conversation_id`, `peer_user_id`, `last_activity_at`, `last_message` (объект сообщения как в ленте сообщений или `null`, если сообщений ещё не было). Сортировка: по последней активности (сообщение или создание диалога), новые сверху.

### Сообщения с одним другом

| Метод | Путь | Назначение |
| ----- | ---- | ---------- |
| `GET` | `/chat/direct/messages?peer_user_id=<uuid>&limit=&offset=` | История; порядок **от новых к старым**. |
| `POST` | `/chat/direct/messages` | Отправить сообщение (текст и/или `media_ids`). |
| `DELETE` | `/chat/direct/messages/:messageId` | **Жёсткое** удаление; право на удаление у **любого участника** диалога. |

Тело `POST`:

```json
{
  "peer_user_id": "uuid",
  "body": "опционально: текст или подпись",
  "media_ids": ["uuid", "uuid"]
}
```

### Блокировка

| Метод | Путь | Назначение |
| ----- | ---- | ---------- |
| `GET` | `/chat/direct/blocks` | Список пользователей, которых **я** заблокировал (`user_id`, `blocked_at`). |
| `POST` | `/chat/direct/blocks` | Заблокировать: `{ "blocked_user_id": "uuid" }`. Ответ **201** `{ "ok": true }`. Повтор — **409**. |
| `DELETE` | `/chat/direct/blocks/:blockedUserId` | Снять блок. Нет записи — **404**. |

После блокировки **оба** пользователя не могут пользоваться чатом друг с другом, пока блок не снят (достаточно снять блок инициатором).

---

## WebSocket (Socket.IO), namespace `/chat`

Подключение (пример):

```text
io("https://api.example.com/chat", { auth: { token: jwtString } })
```

### События клиента → сервер

| Событие | Тело | Ack |
| ------- | ---- | --- |
| `direct:subscribe` | `{ "peer_user_id": "uuid" }` | `{ "conversation_id": "uuid" }` — подписка на комнату диалога для push в реальном времени. |
| `direct:send` | `{ "peer_user_id": "uuid", "body": "...", "media_ids": [] }` — `body` и `media_ids` как в REST | `{ "message": { ...полное сообщение с media } }` |

Ошибки приходят как ответ с ошибкой (например объект с `code` и `message`).

### События сервер → клиент

| Событие | Тело |
| ------- | ---- |
| `direct:message` | То же, что элемент `message` в ack `direct:send`: `message_id`, `conversation_id`, `sender_id`, `body`, `created_at`, `media`. |
| `direct:message_deleted` | `{ "conversation_id": "uuid", "message_id": "uuid" }` — после `DELETE /chat/direct/messages/:messageId` всем в комнате диалога (кто сделал `direct:subscribe` или получал сообщения из этого чата). Удаливший клиент тоже получит событие, если сокет в комнате. |

Клиенты в одной комнате диалога получают `direct:message` после отправки любым участником (включая отправителя, если он в комнате).

---

## Коды ошибок (кратко)

| Ситуация | HTTP / сокет |
| -------- | ------------ |
| Не друзья | **403** |
| Есть блокировка между пользователями | **403** «Direct chat is not available» |
| Невалидные медиа / не `ready` / не image\|video | **400** |
| Удаление чужого сообщения без доступа к диалогу | **404** |
| Повторная блокировка | **409** |

---

## Рекомендуемый порядок на клиенте

1. Логин → JWT.  
2. `GET /chat/direct/conversations` — список диалогов.  
3. Для экрана чата: `GET /chat/direct/messages?peer_user_id=...` + подключение к `/chat`, `direct:subscribe` с тем же другом.  
4. Отправка: `direct:send` или `POST /chat/direct/messages`; для медиа сначала `media` API.  
5. Удаление: `DELETE /chat/direct/messages/:id`; слушать `direct:message_deleted`, чтобы убрать сообщение у собеседника в реальном времени.  
6. Блок: `POST /chat/direct/blocks`; разблок: `DELETE /chat/direct/blocks/:uuid`.
