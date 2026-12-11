-- NULL preserves the stock state of existing items until staff change it.
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS unavailable_until timestamptz(3);
