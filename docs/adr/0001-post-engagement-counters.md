# ADR 0001: Post engagement counters (reactions, comments)

## Status

Accepted (design for phase 8; implementation deferred).

## Context

Feeds and post detail endpoints need reaction and comment counts. `DATABASE.md` §2 mentions triggers that update counters. Phase 8 (`DATABASE_IMPLEMENTATION_PLAN` §8.4) must choose between:

- **Denormalized columns** on `posts` (e.g. `likes_count`, `reactions_total_count`, optional JSONB per type, `comments_count`)
- **Materialized views** (MV) aggregating from `reactions` / `comments`
- **On-read aggregates** only (subqueries), as today for `likes_count`

## Decision

1. **Primary path for API latency**: maintain **denormalized integer columns** on `posts` for counts that the mobile/web client needs on every feed row, updated **in the same transaction** as the mutating write (insert/delete reaction, insert/delete comment) from the application layer, or via **AFTER INSERT/DELETE triggers** on `reactions` and `comments` if we prefer the database as the single updater.
2. **Per–reaction-type breakdown** (optional): either additional nullable/int columns (`reaction_love_count`, …) if the product fixes a small set of types, or a **narrow side table** `post_reaction_totals (post_id, reaction_type, count)` with PK `(post_id, reaction_type)` maintained by trigger — avoids wide `posts` rows when many types exist.
3. **Materialized views**: use only for **analytics, moderation dashboards, or rare batch reports** where stale data (refresh interval) is acceptable — not as the source of truth for the main feed.

## Consequences

- **Pros**: O(1) read cost on feed joins; predictable p95; simple `ORDER BY likes_count` for sort options.
- **Cons**: Every write path that affects counts must stay consistent (triggers reduce application bugs; expand/contract migrations when adding columns).
- **Rejected for hot path**: MV-based counts for the feed — refresh lag and `REFRESH MATERIALIZED VIEW CONCURRENTLY` operational cost are poor fit for user-visible immediacy.

## Notes

- Subquery counts (current approach) remain valid for **early phase / low volume**; migrate to denormalized columns when `EXPLAIN` and load tests show feed queries dominated by aggregate subqueries.
- Read replicas: if counts are updated in the primary transaction, replicas lag only by replication lag; acceptable for social counts for most products.
