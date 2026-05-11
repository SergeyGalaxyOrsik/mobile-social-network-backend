ALTER TABLE reactions DROP CONSTRAINT IF EXISTS chk_reactions_type;

ALTER TABLE reactions
  ADD CONSTRAINT chk_reactions_type CHECK (
    reaction_type IN ('like', 'love', 'laugh', 'sad', 'wow', 'angry')
  );
