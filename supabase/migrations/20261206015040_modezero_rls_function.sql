-- Supabase puts the function public.rls_auto_enable() in a new project: it switches row level
-- security on for every table that is made. Nobody needs to call it by hand, so the public roles
-- lose the right to (the security adviser asks for this). The trigger that uses it keeps working.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
