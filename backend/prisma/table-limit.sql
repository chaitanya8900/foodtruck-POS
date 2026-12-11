BEGIN;
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS max_tables integer CHECK (max_tables >= 0);

CREATE OR REPLACE FUNCTION public.check_branch_table_limit() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE capacity integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.business_id = OLD.business_id THEN RETURN NEW; END IF;
  END IF;
  SELECT max_tables INTO capacity FROM public.businesses WHERE id = NEW.business_id FOR NO KEY UPDATE;
  IF capacity IS NOT NULL AND (SELECT count(*) FROM public.tables WHERE business_id = NEW.business_id) >= capacity THEN
    RAISE EXCEPTION 'BRANCH_TABLE_LIMIT_REACHED';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS branch_table_limit ON public.tables;
CREATE TRIGGER branch_table_limit BEFORE INSERT OR UPDATE OF business_id ON public.tables
FOR EACH ROW EXECUTE FUNCTION public.check_branch_table_limit();
COMMIT;
