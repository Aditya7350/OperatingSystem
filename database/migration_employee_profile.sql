-- Extend employee profiles with user-defined domains and job positions.
ALTER TABLE users
  ALTER COLUMN department TYPE VARCHAR(120),
  ADD COLUMN IF NOT EXISTS position VARCHAR(120);
