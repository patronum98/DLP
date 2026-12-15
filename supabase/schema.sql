-- 하루 기록장 sync: run once in the Supabase project's SQL editor.
-- One row per stored key of the app; each person sees and changes only their own rows.

create table if not exists public.haru_kv (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  value text,                       -- null marks a key deleted on a phone
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, key)
);

create index if not exists haru_kv_user_updated on public.haru_kv (user_id, updated_at);

alter table public.haru_kv enable row level security;

drop policy if exists "own rows" on public.haru_kv;
create policy "own rows" on public.haru_kv
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- The server's clock decides updated_at, so phones with a wrong clock still sync in order.
create or replace function public.haru_kv_touch() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists haru_kv_touch on public.haru_kv;
create trigger haru_kv_touch before insert or update on public.haru_kv
  for each row execute function public.haru_kv_touch();

-- 설정 › 동기화 › 계정 삭제: removes the account and, through the cascade, every row.
create or replace function public.delete_my_account() returns void
  language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
