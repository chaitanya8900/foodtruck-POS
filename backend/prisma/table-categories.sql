BEGIN;
CREATE TABLE IF NOT EXISTS table_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name varchar(60) NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  UNIQUE (business_id, name)
);
CREATE UNIQUE INDEX IF NOT EXISTS table_categories_default ON table_categories(business_id) WHERE is_default;
CREATE UNIQUE INDEX IF NOT EXISTS table_categories_names ON table_categories(business_id,lower(name));
ALTER TABLE tables ADD COLUMN IF NOT EXISTS section_id uuid REFERENCES table_categories(id);
ALTER TABLE tables ADD COLUMN IF NOT EXISTS table_number varchar(100);
CREATE UNIQUE INDEX IF NOT EXISTS table_section_numbers ON tables(business_id,coalesce(section_id,'00000000-0000-0000-0000-000000000000'::uuid),lower(table_number)) WHERE table_number IS NOT NULL;
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS section_prices jsonb NOT NULL DEFAULT '{}';
ALTER TABLE table_categories ADD COLUMN IF NOT EXISTS menu_category_ids jsonb;
ALTER TABLE table_categories ENABLE ROW LEVEL SECURITY;
COMMIT;
