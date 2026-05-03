# ADR 0002: Phase 8 — feed placement, notification delivery, DB routines

## Status

Accepted (implements `DATABASE_IMPLEMENTATION_PLAN` §8 together with migration `012_phase8_notifications_moderation_routines.sql`).

## Context

Phase 8 covers triggers, stored routines, notification side effects, engagement counters, and optional SQL-side feed assembly. The mobile API already builds feed rows in NestJS (`PostsRepository`) with visibility rules, blocking (`social_users_block_each_other`), presigned/public media URLs, and hashtag aggregates.

## Decisions

### 8.1 Self-follow

**Single source of truth:** the existing `CHECK (follower_id <> following_id)` on `follows`. No redundant `BEFORE INSERT` trigger; document only.

### 8.2 Cascade on post delete

**Single source of truth:** existing `ON DELETE CASCADE` from `comments`, `reactions`, `post_media`, and downstream tables. No `DELETE` trigger on `posts`.

### 8.3 Like / comment → notifications

**Inbox rows in PostgreSQL:** `AFTER INSERT` triggers on `reactions` (like only) and `comments` call `send_notification`, which validates `notification_types.code` and inserts into `notifications`.

**Push / FCM / outbox:** not in triggers. High-volume or retryable delivery belongs in the application (or a dedicated outbox table + worker) so failures do not roll back the social write.

### 8.4 Counters

Aligns with [ADR 0001](./0001-post-engagement-counters.md): `posts.likes_count`, `posts.comments_count`, `posts.view_count` maintained by triggers; feed queries read columns instead of per-row aggregates.

### 8.8 `get_user_feed(user_id)`

**Keep feed assembly in the application** with existing indexes. A SQL `get_user_feed` would duplicate visibility/blocking rules and could not attach signed URLs without leaking storage keys or coupling the DB to S3.

### 8.5 / 8.6 / 8.7 / 8.9 / 8.10

Expose `create_post`, `ban_user`, `send_notification`, `get_mutual_friends`, and `calculate_popularity_score` in the database for atomicity and reuse; call sites live in `PostgresRoutinesRepository` (infra) until a domain port is introduced.

## Consequences

- **Pros:** Strong invariants (counts, notification type codes), fewer aggregate subqueries on hot read paths, clear split between inbox persistence (DB) and push (app).
- **Cons:** Business rules split across SQL and TypeScript; migrations must be reviewed like application code; `p_notify_followers = true` inside `create_post` can fan out many rows — use only for small graphs or replace with a job.

## Related

- `DATABASE.md` §2  
- `migrations/012_phase8_notifications_moderation_routines.sql`
