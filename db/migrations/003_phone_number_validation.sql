-- Enforce Ghana phone numbers as exactly 10 digits whenever supplied.
-- NOT VALID avoids failing the migration because of any legacy rows, while
-- PostgreSQL still enforces these checks for all new inserts and updates.
BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='guardians_phone_10_digits') THEN
    ALTER TABLE guardians ADD CONSTRAINT guardians_phone_10_digits CHECK (phone IS NULL OR phone ~ '^[0-9]{10}$') NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='guardians_alternate_phone_10_digits') THEN
    ALTER TABLE guardians ADD CONSTRAINT guardians_alternate_phone_10_digits CHECK (alternate_phone IS NULL OR alternate_phone ~ '^[0-9]{10}$') NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='school_users_phone_10_digits') THEN
    ALTER TABLE school_users ADD CONSTRAINT school_users_phone_10_digits CHECK (phone IS NULL OR phone ~ '^[0-9]{10}$') NOT VALID;
  END IF;
END $$;
COMMIT;
