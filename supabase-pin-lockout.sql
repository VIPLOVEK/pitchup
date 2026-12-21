-- PIN lockout: after 5 wrong PINs a player is locked out for 15 minutes.
-- Until this is run the app still works; it just doesn't limit PIN guesses.
ALTER TABLE players ADD COLUMN IF NOT EXISTS pin_failed_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz;
