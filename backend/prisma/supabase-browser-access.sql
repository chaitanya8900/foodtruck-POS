-- The web app uses Express for restaurant data and Supabase only for authentication.
-- Apply after provisioning the tables in a Supabase project.
DO $$
DECLARE
  table_name text;
  browser_role text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'businesses', 'subscription_payments', 'users', 'menu_categories', 'menu_items',
    'modifier_groups', 'modifier_options', 'table_categories', 'tables', 'orders', 'order_items',
    'payments', 'kitchen_print_changes', 'print_jobs', 'token_sequences', 'audit_logs',
    'staff_sessions', 'staff_factors', 'business_settings', 'print_agent_sessions', 'menu_photos'
  ] LOOP
    IF to_regclass(format('public.%I', table_name)) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', table_name);
    FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', table_name, browser_role);
    END LOOP;
  END LOOP;
END $$;
