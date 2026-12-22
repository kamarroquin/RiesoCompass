create or replace function public.handle_password_change() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  begin
    update public.profiles set password_changed_at = now() where id = new.id;
  exception when others then
    -- Never block a password change or recovery because of this bookkeeping.
    raise warning 'handle_password_change failed for %: %', new.id, sqlerrm;
  end;
  return new;
end $$;
revoke all on function public.handle_password_change() from public, anon, authenticated;