-- Update only the built-in demo records that still have their original display names.
BEGIN;
UPDATE businesses
SET name = 'The Gourmet Kitchen'
WHERE id = '00000000-0000-0000-0000-000000000001'
  AND name IN ('The Rolling Food Truck', 'The Rolling Gourmet Food Truck');

UPDATE businesses
SET receipt_header = replace(receipt_header, 'The Rolling Gourmet Food Truck', 'The Gourmet Kitchen')
WHERE id = '00000000-0000-0000-0000-000000000001'
  AND receipt_header = E'The Rolling Gourmet Food Truck\nFresh, Fast & Delicious\nGSTIN: 36AAAAA0000A1Z5 | FSSAI: 13621014000123';

UPDATE users
SET name = 'Branch Admin'
WHERE business_id = '00000000-0000-0000-0000-000000000001'
  AND email = 'admin@foodtruck.com' AND name = 'Truck Admin';
COMMIT;
