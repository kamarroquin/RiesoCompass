drop trigger if exists on_auth_user_password_changed on auth.users;
create trigger on_auth_user_password_changed after update of encrypted_password on auth.users
  for each row when (new.encrypted_password is distinct from old.encrypted_password)
  execute function public.handle_password_change();