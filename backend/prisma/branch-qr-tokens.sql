BEGIN;

ALTER TABLE businesses ADD COLUMN unified_qr_token varchar(18) NOT NULL DEFAULT ('m_' || translate(substr(encode(sha256(uuid_send(gen_random_uuid())), 'base64'), 1, 16), '+/', '-_'));
CREATE UNIQUE INDEX businesses_unified_qr_token_key ON businesses (unified_qr_token);

-- Preserve the return link on orders placed through an earlier unified QR.
UPDATE orders AS o
SET qr_token_id = b.unified_qr_token
FROM businesses AS b
WHERE o.business_id = b.id AND o.source = 'QR' AND o.table_id IS NULL
  AND (o.qr_token_id IS NULL OR o.qr_token_id IN ('main', 'qr_main', 'branch-' || b.id::text));

COMMIT;
