BEGIN;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS settled_bill_id uuid REFERENCES orders(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX IF NOT EXISTS orders_settled_bill_id_idx ON orders(settled_bill_id);
COMMIT;
