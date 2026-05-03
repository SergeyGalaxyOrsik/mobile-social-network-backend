**1\. Таблицы и связи**

**1.1 Пользователи и профили**

- **users** - учётные записи пользователей  
   PK: user_id  
   Атрибуты: email, password_hash, created_at, status  
   Примечание: нормализовано.
- **profiles** - публичный профиль  
   PK: profile_id, FK: user_id → users  
   Атрибуты: username, bio, avatar_id, birth_date, city_id → cities (ON DELETE SET NULL, опционально)  
   Примечание: отдельная таблица для расширяемости и 3НФ.
- **user_settings** - настройки интерфейса  
   PK: user_id, FK → users  
   Атрибуты: theme_id → themes, language_id → languages, timezone; коды темы/языка для API берутся join-ом из справочников (3НФ).
- **privacy_settings**  
   PK: user_id, FK → users  
   Атрибуты: profile_visibility, posts_visibility, messages_allowed
- **roles** - роли пользователей  
   PK: role_id  
   Атрибуты: role_name (admin, moderator, user)
- **user_roles** - M-M связь users ↔ roles  
   PK: (user_id, role_id), FK → users, roles

**1.2 Социальные связи**

- **follows** - подписки (1-M)  
   PK: (follower_id, following_id), FK → users  
   CHECK: follower_id ≠ following_id. Индексы по follower_id / following_id.
- **friend_requests** - заявки в друзья  
   PK: request_id (UUID), FK: requester_id, recipient_id → users  
   Атрибуты: status (pending | accepted | declined | cancelled), created_at, resolved_at  
   Частичный UNIQUE: не более одной pending-заявки на пару (requester_id, recipient_id).
- **blocks** - единая модель блокировки пользователя (соцграф, лента, поиск, прямой чат)  
   PK: (blocker_id, blocked_id), CHECK blocker ≠ blocked, FK → users, индекс по blocked_id.  
   Триггер после INSERT: удаляет обе направленности из **follows**, все заявки **friend_requests** между парой и строку **friends** (упорядоченная пара).  
   Чтение «заблокированы ли A и B»: SQL-функция `social_users_block_each_other(A,B)` по таблице **blocks** (миграции `012_social_user_blocks.sql`, затем `013_blocks_consolidation_and_polymorphic_reports.sql`). Таблица **direct_user_blocks** удалена после бэкфилла в **blocks**.
- **friends** - взаимные друзья  
   PK: (user_a_id, user_b_id) с инвариантом user_a_id < user_b_id, FK → users

**1.3 Контент**

- **posts** - публикации  
   PK: post_id, FK → users  
   Атрибуты: content, visibility, created_at, updated_at  
   Процедура: авто-присвоение уникального post_code.
- **post_media** - M-M связь posts ↔ media_files  
   PK: (post_id, media_id), FK → posts ON DELETE CASCADE, FK → media_files ON DELETE CASCADE  
   Атрибуты: sort_order (порядок вложений в посте)
- **media_files** - все медиа  
   PK: media_id, FK → users  
   Атрибуты: type (MIME), path (S3 key), size (байт), upload_status (pending | ready | failed | aborted), s3_upload_id (идентификатор multipart-загрузки в S3, пока загрузка не завершена)
- **hashtags**  
   PK: hashtag_id, `name` (UNIQUE, stored lowercase `[a-z0-9_]` for case-insensitive identity)
- **post_hashtags** - M-M посты ↔ хэштеги  
   PK: (post_id, hashtag_id)

**1.4 Реакции и комментарии**

- **comments** - комментарии  
   PK: comment_id, FK → posts, users  
   Триггер: при удалении поста удаляются комментарии.
- **comment_likes** - M-M связь users ↔ comments
- **reactions** - M-M связь users ↔ posts с типом реакции  
   Атрибуты: reaction_type (`like` \| `love` \| `laugh` \| `sad` \| `wow` \| `angry`, CHECK в БД)

**1.5 Сообщения (канон продукта: только 1:1 между друзьями)**

- **direct_conversations** — беседа на ровно двух пользователей  
   PK: `conversation_id` (UUID). Инвариант: `user_low_id` < `user_high_id`, UNIQUE по паре. FK → **users**.
- **direct_messages** — сообщения в беседе  
   PK: `message_id`, FK → **direct_conversations**, FK `sender_id` → **users**, поля `body`, `created_at`.
- **direct_message_attachments** — M-M сообщение ↔ **media_files** (порядок `sort_order`).
- Универсальная модель **dialogs** / **dialog_participants** / **messages** из ранних версий документа **не используется** до появления групповых чатов; при расширении продукта планируется отдельный эпик миграции (см. `docs/DATABASE_IMPLEMENTATION_PLAN.md` фаза 5).

**1.6 Уведомления**

- **notification_types** — справочник типов (`type_code` UNIQUE, флаги по умолчанию для каналов).  
  PK: `notification_type_id` (SMALLSERIAL). Сиды: `friend_request`, `friend_added`, `friend_new_post`, `post_reaction`, `post_comment`, `direct_message`.
- **notifications** — экземпляры уведомлений для получателя.  
  PK: `notification_id` (UUID). FK: `user_id` → users (получатель), `notification_type_id` → notification_types, `actor_user_id` → users (инициатор, nullable).  
  Поля: `title`, `body`, `payload` (JSONB, объект), `read_at`, `created_at`. Индекс `(user_id, created_at DESC)` под ленту.
- **user_notification_preferences** — переопределения каналов по типу (1:M от user к типам через составной PK).  
  PK: `(user_id, notification_type_id)`. Поля: `push_enabled`, `in_app_enabled`. Отсутствие строки означает «дефолт из notification_types»; вместе с **privacy_settings** (например `messages_allowed`) правила доставки задаются в сервисном слое.
- **notification_push_outbox** — очередь доставки push (1:1 с `notifications` по `notification_id` UNIQUE): `status` (`pending` | `sent` | `failed`), `attempts`, `last_error`, `processed_at`. Обработка после коммита вставки уведомления.

**1.7 Модерация** (миграция `012_moderation.sql`)

- **report_reasons** — справочник причин (PK `reason_id` SMALLSERIAL, уникальный `code`, `label`, `sort_order`).
- **reports** — унифицированная жалоба: `target_type` (`user` \| `post` \| `comment`) и ровно одна из целей `target_user_id` \| `target_post_id` \| `target_comment_id` (CHECK); FK `reason_id` → **report_reasons**; `reporter_id` → **users**; поля `details`, `status` (`pending` \| `triaged` \| `resolved` \| `dismissed`), `reviewed_by`, `reviewed_at`, `resolution_note`, `created_at`. Данные из legacy **user_reports** переносятся той же миграцией, затем **user_reports** удаляется.
- **moderation_action_types** — справочник кодов действий (`warn`, `content_delete`, `user_ban`, `report_status_change`).
- **moderation_logs** — журнал: `moderator_id` → **users**, опционально `subject_user_id`, опционально `report_id` → **reports** (ON DELETE SET NULL), `action_type_id` → **moderation_action_types**, `details` (JSONB), `created_at`.
- **bans** — `user_id`, `issued_by`, `reason_text`, `starts_at`, `ends_at` (NULL = до ручного снятия), `lifted_at`, `lifted_by`, `created_at`. Функция **`ban_user`** выставляет `users.status_id = suspended`, пишет **bans** и **moderation_logs** (`user_ban`); каскады подписок/видимости — фаза 8.

**1.8 Логирование**

- **user_sessions** — серверные refresh-сессии  
  PK: `session_id` (UUID), FK: `user_id` → `users` ON DELETE CASCADE  
  Поля: `refresh_token_hash` (SHA-256 hex, 64 символа; сырой токен не хранится), `user_agent`, `ip_address` (INET), `expires_at`, `revoked_at`, `created_at`  
  Индексы: уникальный по `refresh_token_hash`; по `(user_id, expires_at)`; частичный по `user_id` где `revoked_at IS NULL`.
- **login_history** — попытки входа / регистрации (append-only)  
  PK: `login_history_id` (BIGSERIAL), FK: `user_id` → `users` ON DELETE CASCADE (NULL только для `failure_unknown_email`)  
  Поля: `email_attempted`, `outcome` (`success_login` \| `success_register` \| `failure_unknown_email` \| `failure_bad_password`), `ip_address`, `user_agent`, `created_at`  
  Индексы: `(user_id, created_at DESC)` (частичный где `user_id IS NOT NULL`); `created_at DESC` для retention.
- **activity_logs** — доменные и аудит-события  
  PK: `activity_log_id` (BIGSERIAL), FK: `actor_user_id` → `users` ON DELETE CASCADE (nullable для будущих системных событий)  
  Поля: `event_type`, `entity_type` + `entity_id` (оба NULL или оба заданы), `payload` (JSONB), `created_at`  
  Индексы: `(actor_user_id, created_at DESC)`; `(entity_type, entity_id)`; `created_at DESC` для retention.

Retention / GDPR: при удалении пользователя каскадом очищаются связанные строки; периодическая очистка старых записей — `AuditRetentionService` (env: `AUDIT_*_RETENTION_DAYS`, см. `.env.example`).

**1.9 Гео и настройки**

- **countries** — PK `country_id` (SERIAL), уникальные `iso_alpha2`, `iso_alpha3`, `name`, `sort_order` (каталог для UI/фильтров).
- **cities** — PK `city_id` (BIGSERIAL), FK `country_id` → countries (ON DELETE RESTRICT), `name`, UNIQUE (`country_id`, `name`); индекс по `country_id` для выборки городов страны.
- **languages** — PK `language_id` (SMALLSERIAL), уникальный `code` (например `en`, `ru`), `name_en`, `name_native`, `is_rtl`, `sort_order`; сиды в миграции, расширение — новые строки + индексация при росте каталога.
- **themes** — PK `theme_id` (SMALLSERIAL), уникальный `code` (`system`, `light`, `dark`), `label`, `sort_order`; FK из `user_settings.theme_id`.

**1.10 Расширения**

- **saved_posts** — закладки пользователя на чужие/свои посты  
  PK: `(user_id, post_id)`, FK → `users`, `posts` ON DELETE CASCADE  
  Атрибуты: `saved_at` (обновляется при повторном «сохранить»)  
  Индексы: `(user_id, saved_at DESC)`, `(post_id)` для каскадов/аналитики.
- **draft_posts** — черновики вне ленты `posts`  
  PK: `draft_id`, FK: `user_id` → `users`  
  Атрибуты: `content`, `visibility` (как у `posts`), `post_code` UNIQUE (клиентский deep link), `created_at`, `updated_at`  
  При публикации создаётся строка в `posts` с **новым** `post_code`; черновик удаляется.
- **draft_post_media** — M-M `draft_posts` ↔ `media_files`, PK `(draft_id, media_id)`, `sort_order`.
- **content_views** — учёт просмотров **авторизованных** пользователей без дублей  
  PK: `(user_id, post_id)`, FK → `users`, `posts` ON DELETE CASCADE  
  Атрибуты: `first_viewed_at`, `last_viewed_at` (UPSERT обновляет последний просмотр).  
  Индексы: `(post_id)`; `(user_id, last_viewed_at DESC)` под ленту/историю просмотров пользователя.  
  Анонимные просмотры в этой таблице не хранятся (при необходимости — отдельный счётчик/агрегат).
- **tags_custom** — пользовательские метки (не `hashtags`)  
  PK: `tag_id`, FK: `user_id` → `users`  
  Атрибуты: `name`, `created_at`; UNIQUE `(user_id, lower(trim(name)))`.
- **saved_post_tags** — M-M закладка ↔ метка в рамках владельца  
  PK: `(user_id, post_id, tag_id)`, FK → `saved_posts`, `tags_custom`; триггер проверяет, что `tag_id` принадлежит тому же `user_id`.

**2\. Триггеры, процедуры, функции**

- **Триггеры**:
  - запрет подписки на самого себя,
  - удаление зависимых комментариев и реакций при удалении поста,
  - автоматическое создание уведомлений при лайке/комментарии,
  - обновление счётчиков просмотров и реакций.
- **Процедуры**:
  - create_post(user_id, content, media_ids, hashtags)
  - ban_user(user_id, reason) - бан с записью в журнал
  - send_notification(user_id, type, data)
- **Функции**:
  - get_user_feed(user_id) - формирует ленту по подпискам
  - get_mutual_friends(user1, user2)
  - calculate_popularity_score(post_id)

**3\. Бизнес-процессы**

- Пользователь регистрируется → создаётся запись в users + profiles
- Пользователь создаёт пост → процедура create_post вставляет пост + связи с медиа + хэштеги + уведомления подписчиков
- Пользователь лайкает пост → триггер обновляет счётчик и создаёт уведомление
- Модератор банит пользователя → процедура ban_user, триггер снимает все подписки, комментарии и т.д.
- Сообщения 1:1 → при необходимости статусы доставки/прочтения отдельной таблицей по участникам (см. план фазы 5.B)

**M‑M таблицы**

- **user_roles**
  - **Назначение:** связь пользователей с ролями (user, moderator, admin)
  - **PK:** (user_id, role_id)
  - **FK:** user_id → users, role_id → roles
  - **Примечание:** позволяет одному пользователю иметь несколько ролей.
- **follows** _(для подписок можно считать M‑M)_
  - **Назначение:** кто на кого подписан
  - **PK:** (follower_id, following_id)
  - **FK:** follower_id → users, following_id → users
  - **Примечание:** подписки, где один пользователь может подписаться на многих, а на одного могут подписаться многие.
- **friends** _(взаимные друзья, опционально через follows)_
  - **Назначение:** хранение пар друзей
  - **PK:** (user_a_id, user_b_id) с инвариантом `user_a_id` < `user_b_id` (см. §1.2)
  - **FK:** user_a_id → users, user_b_id → users
  - **Примечание:** хранит взаимную дружбу; дубликаты направлений исключены упорядочиванием пары.
- **post_hashtags**
  - **Назначение:** связывает посты с хэштегами
  - **PK:** (post_id, hashtag_id)
  - **FK:** post_id → posts, hashtag_id → hashtags
  - **Примечание:** один пост может иметь много хэштегов, один хэштег может быть у многих постов.
- **post_media**
  - **Назначение:** связывает посты с медиафайлами
  - **PK:** (post_id, media_id)
  - **FK:** post_id → posts, media_id → media_files
- **comment_likes**
  - **Назначение:** пользователи лайкают комментарии
  - **PK:** (user_id, comment_id)
  - **FK:** user_id → users, comment_id → comments
- **reactions**
  - **Назначение:** пользователи ставят реакции к постам (`like`, `love`, `laugh`, `sad`, `wow`, `angry`)
  - **PK:** (user_id, post_id, reaction_type)
  - **FK:** user_id → users, post_id → posts
- **direct_conversations** (пара пользователей в упорядоченном виде)
  - **PK:** conversation_id; **UNIQUE:** (user_low_id, user_high_id) при user_low_id < user_high_id
- **direct_message_attachments**
  - **Назначение:** вложения к сообщениям прямого чата
  - **PK:** (message_id, media_id)
  - **FK:** message_id → direct_messages, media_id → media_files
- **saved_posts**
  - **Назначение:** пользователи сохраняют посты
  - **PK:** (user_id, post_id)
  - **FK:** user_id → users, post_id → posts
- **saved_post_tags**
  - **Назначение:** пользовательские метки на сохранённых постах
  - **PK:** (user_id, post_id, tag_id)
  - **FK:** (user_id, post_id) → saved_posts, tag_id → tags_custom
