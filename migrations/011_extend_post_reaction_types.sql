-- Phase 4.1: allow multiple post reaction types (DATABASE.md §1.4, DATABASE_IMPLEMENTATION_PLAN §4.1)

ALTER TABLE reactions DROP CONSTRAINT IF EXISTS chk_reactions_type;

ALTER TABLE reactions
  ADD CONSTRAINT chk_reactions_type CHECK (
    reaction_type IN ('like', 'love', 'laugh', 'sad', 'wow', 'angry')
  );
