BEGIN;
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS max_staff integer;
-- Serialize seat allocation and limit changes on the same branch row.
CREATE OR REPLACE FUNCTION public.check_branch_staff_seat() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE capacity integer;
BEGIN
  IF NOT NEW.is_active OR NEW.role IN ('SUPER_ADMIN','SAAS_OWNER') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.business_id = NEW.business_id AND OLD.is_active AND OLD.role NOT IN ('SUPER_ADMIN','SAAS_OWNER') THEN RETURN NEW; END IF;
  END IF;
  SELECT max_staff INTO capacity FROM public.businesses WHERE id = NEW.business_id FOR NO KEY UPDATE;
  IF capacity IS NOT NULL AND (SELECT count(*) FROM public.users WHERE business_id = NEW.business_id
      AND is_active AND role NOT IN ('SUPER_ADMIN','SAAS_OWNER')) >= capacity THEN
    RAISE EXCEPTION 'BRANCH_STAFF_LIMIT_REACHED';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS branch_staff_seat ON public.users;
CREATE TRIGGER branch_staff_seat BEFORE INSERT OR UPDATE OF business_id, is_active, role ON public.users
FOR EACH ROW EXECUTE FUNCTION public.check_branch_staff_seat();
COMMIT;
