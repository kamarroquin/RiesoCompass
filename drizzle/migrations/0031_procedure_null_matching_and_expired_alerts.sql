DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.import_procedures(jsonb,boolean)'::regprocedure);
  old_predicate text := 'v_uid is not null or public.norm_name(p.source_unit) = public.norm_name(v_src)';
BEGIN
  IF position(old_predicate in definition) = 0 THEN
    RAISE EXCEPTION 'Expected procedure matching predicate was not found';
  END IF;
  EXECUTE replace(definition, old_predicate, 'v_uid is not null or public.norm_name(p.source_unit) is not distinct from public.norm_name(v_src)');
END $migration$;

ALTER POLICY "read own notifications" ON public.notifications
  USING (user_id = (select auth.uid()) AND NOT public.password_expired());
ALTER POLICY "update own notifications" ON public.notifications
  USING (user_id = (select auth.uid()) AND NOT public.password_expired())
  WITH CHECK (user_id = (select auth.uid()) AND NOT public.password_expired());