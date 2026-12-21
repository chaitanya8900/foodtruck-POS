BEGIN;
CREATE TABLE IF NOT EXISTS staff_sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_activity timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS staff_sessions_expires_at_idx ON staff_sessions (expires_at);
ALTER TABLE staff_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON staff_sessions FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
    EXECUTE format('REVOKE ALL ON staff_sessions FROM %I', r);
  END LOOP;
END $$;
COMMIT;
