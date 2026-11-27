BEGIN;
ALTER TYPE "PrintJobStatus" ADD VALUE IF NOT EXISTS 'SUBMITTED';
ALTER TYPE "PrintJobStatus" ADD VALUE IF NOT EXISTS 'SIMULATED';
ALTER TYPE "PrintJobStatus" ADD VALUE IF NOT EXISTS 'UNKNOWN';
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS payload jsonb;
CREATE TABLE IF NOT EXISTS kitchen_print_changes (
  order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  revision uuid NOT NULL
);
ALTER TABLE kitchen_print_changes ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION mark_kitchen_print_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid;
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN target := NEW.id; ELSIF TG_OP = 'DELETE' THEN target := OLD.order_id; ELSE target := NEW.order_id; END IF;
  IF EXISTS (SELECT 1 FROM print_jobs WHERE order_id = target AND document_type = 'KOT' AND NOT is_reprint)
     AND EXISTS (SELECT 1 FROM orders WHERE id = target AND order_status <> 'CANCELLED') THEN
    INSERT INTO kitchen_print_changes(order_id,revision) VALUES(target,gen_random_uuid())
    ON CONFLICT(order_id) DO UPDATE SET revision=excluded.revision;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS kitchen_item_changed ON order_items;
CREATE TRIGGER kitchen_item_changed AFTER INSERT OR UPDATE OR DELETE ON order_items
FOR EACH ROW EXECUTE FUNCTION mark_kitchen_print_change();
DROP TRIGGER IF EXISTS kitchen_note_changed ON orders;
CREATE TRIGGER kitchen_note_changed AFTER UPDATE OF special_instructions ON orders
FOR EACH ROW WHEN (OLD.special_instructions IS DISTINCT FROM NEW.special_instructions)
EXECUTE FUNCTION mark_kitchen_print_change();
CREATE TABLE IF NOT EXISTS print_agent_sessions (
  branch_id uuid PRIMARY KEY, session_id uuid NOT NULL, expires_at timestamptz(3) NOT NULL,
  command_id uuid, deadline timestamptz(3), command jsonb, result jsonb
);
ALTER TABLE print_agent_sessions ENABLE ROW LEVEL SECURITY;
COMMIT;
