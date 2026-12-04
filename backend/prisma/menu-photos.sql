BEGIN;
CREATE TABLE IF NOT EXISTS public.menu_photos (
  filename text PRIMARY KEY,
  business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL ON UPDATE CASCADE,
  mime_type text NOT NULL,
  image_data bytea NOT NULL,
  created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE public.menu_photos ADD COLUMN IF NOT EXISTS storage_path text;
ALTER TABLE public.menu_photos ALTER COLUMN image_data DROP NOT NULL;
CREATE INDEX IF NOT EXISTS menu_photos_business_id_idx ON public.menu_photos(business_id);
REVOKE ALL ON public.menu_photos FROM PUBLIC;
DO $$
DECLARE browser_role text;
BEGIN
  FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON public.menu_photos FROM %I', browser_role);
  END LOOP;
END $$;
COMMIT;
