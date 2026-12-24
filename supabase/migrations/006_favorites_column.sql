ALTER TABLE watchlist
  ADD COLUMN IF NOT EXISTS favorite boolean NOT NULL DEFAULT false;
