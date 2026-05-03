# Загрузка медиа для постов (S3 presigned, multipart)

## Назначение

Файлы изображений и видео **не проходят через бэкенд**: клиент получает от API подписанные URL и отправляет байты напрямую в S3-совместимое хранилище (AWS S3, MinIO). Бэкенд хранит метаданные в `media_files`, связывает объекты с постами через `post_media`, а публичные ссылки отдаёт через `S3_PUBLIC_BASE_URL`.

## Переменные окружения

| Переменная | Смысл | Пример |
|------------|--------|--------|
| `S3_ENDPOINT` | URL API S3 для **серверных** вызовов из бэкенда (`HeadObject`, `CreateMultipartUpload`, …). В Docker Compose обычно `http://minio:9000`. | `http://minio:9000` |
| `S3_PRESIGN_ENDPOINT` | (Опционально) База URL для **presigned** PUT / UploadPart. Если не задано, берётся origin из `S3_PUBLIC_BASE_URL` (например `http://127.0.0.1:9000`). Нужен **доступный клиенту** хост (не имя Docker-сервиса). | `http://127.0.0.1:9000` |
| `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET` | Учётные данные и бакет | см. `.env.example` |
| `S3_PUBLIC_BASE_URL` | База публичных ссылок для чтения (браузер/приложение); также используется для вывода presign endpoint, если `S3_PRESIGN_ENDPOINT` не задан | `http://127.0.0.1:9000/tomo-media` |
| `MEDIA_MAX_FILE_BYTES` | Верхний предел объявленного размера файла | `104857600` (100 MiB) |
| `MEDIA_SINGLE_PUT_MAX_BYTES` | До этого размера выдаётся **один** presigned `PUT` (без multipart) | `8388608` (8 MiB) |
| `MEDIA_PART_SIZE_BYTES` | Размер части для multipart (не меньше 5 MiB, требование S3) | `5242880` |
| `MEDIA_PRESIGN_EXPIRES_SECONDS` | Время жизни presigned URL | `3600` |
| `POST_MAX_MEDIA_COUNT` | Максимум вложений в одном посте | `10` |

**Важно для клиентов:** presigned URL подписываются отдельным клиентом с базой `S3_PRESIGN_ENDPOINT` или с origin из `S3_PUBLIC_BASE_URL`, чтобы в ответе API не попадали внутренние имена вроде `minio:9000`. Клиент должен иметь сетевой доступ к этому хосту и порту для `PUT`. Для физического устройства в LAN задайте `S3_PRESIGN_ENDPOINT` с IP машины, где слушает MinIO (проброшенный порт 9000).

## Модель данных

- `media_files`: `path` — ключ объекта в бакете; `type` — MIME; `size` — размер в байтах; `upload_status`: `pending` → `ready` (или `aborted` / при ошибках сценария).
- `s3_upload_id` заполняется только на время незавершённой multipart-загрузки.
- `post_media`: связь `post_id` + `media_id` и `sort_order` (порядок в посте).

## Поток: маленький файл (single PUT)

1. **POST** `/media/upload/init` с телом `{ "contentType": "image/jpeg", "fileSizeBytes": 12345 }` и заголовком `Authorization: Bearer <JWT>`.
2. Ответ `strategy: "single"` содержит `uploadUrl` — выполнить **HTTP PUT** по этому URL с телом файла и заголовком `Content-Type`, совпадающим с `contentType`.
3. **POST** `/media/:mediaId/complete` с пустым телом `{}` (или без массива `parts`). Сервер делает `HeadObject`, проверяет размер с объявленным при `init`, выставляет `upload_status = ready`.
4. **POST** `/posts` с `{ "content": "...", "mediaIds": ["<uuid>"] }` — вложения только в статусе `ready` и того же пользователя.

## Поток: большой файл (multipart)

1. **POST** `/media/upload/init` — если `fileSizeBytes` больше `MEDIA_SINGLE_PUT_MAX_BYTES`, ответ `strategy: "multipart"` с `uploadId`, `partSizeBytes`, `partCount` (ссылки на части по одной не отдаются пачкой).
2. Для каждой части `partNumber` от 1 до `partCount`: **GET** `/media/:mediaId/multipart/parts/:partNumber/presign` — получить `uploadUrl`, выполнить **PUT** тела части (сырые байты). Сохранить **ETag** из ответа S3 (как в заголовке, часто в кавычках — передавайте строку как вернул сервер).
3. **POST** `/media/:mediaId/complete` с телом:
   ```json
   {
     "parts": [
       { "partNumber": 1, "etag": "\"...\"" },
       { "partNumber": 2, "etag": "\"...\"" }
     ]
   }
   ```
   Сервер вызывает `CompleteMultipartUpload`, затем проверяет размер объекта и помечает медиа как `ready`.
4. Дальше — прикрепление к посту, как в single.

## Отмена загрузки

**DELETE** `/media/:mediaId/upload` — для multipart вызывается `AbortMultipartUpload` в S3; запись переводится в `aborted`. Для single-режима без multipart на S3 отмена только на стороне БД (объект мог не появиться).

## Ошибки и безопасность

- Все эндпоинты медиа требуют JWT; операции разрешены только владельцу (`user_id` в `media_files`).
- В пост можно добавить только медиа со статусом `ready` и тем же `user_id`.
- Повторный `complete` для уже завершённой загрузки вернёт ошибку.
- Неподдерживаемые MIME отклоняются на `init` (список зашит в сервисе: распространённые `image/*` и `video/*` форматы).

## Swagger

OpenAPI: тег `media`, описания запросов/ответов на контроллере [`MediaController`](../src/media/media.controller.ts).
