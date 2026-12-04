ALTER TABLE orders ADD COLUMN IF NOT EXISTS mobile_confirmed_cleared boolean NOT NULL DEFAULT false;
