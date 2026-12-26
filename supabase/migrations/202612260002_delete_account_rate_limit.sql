-- L4 security fix: per-user atomic rate limit for delete-account Edge Function

alter table public.rate_limits
  drop constraint if exists rate_limits_window_kind_check;

alter table public.rate_limits
  add constraint rate_limits_window_kind_check
  check (window_kind in ('minute', 'day', 'delete_account_minute'));

create or replace function public.consume_delete_account_rate_limit(
  p_user_id uuid,
  p_minute_limit integer default 3
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_minute_start timestamptz := date_trunc('minute', v_now);
  v_count integer := 0;
  v_retry_after integer := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':delete_account', 0));

  delete from public.rate_limits
  where user_id = p_user_id
    and window_start < (v_now - interval '2 days');

  select coalesce(
    (
      select request_count
      from public.rate_limits
      where user_id = p_user_id
        and window_kind = 'delete_account_minute'
        and window_start = v_minute_start
    ),
    0
  ) into v_count;

  if v_count >= p_minute_limit then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from ((v_minute_start + interval '1 minute') - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'scope', 'minute',
      'limit', p_minute_limit,
      'remaining_minute', 0,
      'retry_after_seconds', v_retry_after
    );
  end if;

  insert into public.rate_limits (user_id, window_kind, window_start, request_count)
  values (p_user_id, 'delete_account_minute', v_minute_start, 1)
  on conflict (user_id, window_kind, window_start)
  do update set request_count = public.rate_limits.request_count + 1
  returning request_count into v_count;

  return jsonb_build_object(
    'allowed', true,
    'scope', null,
    'limit', p_minute_limit,
    'remaining_minute', greatest(0, p_minute_limit - v_count),
    'retry_after_seconds', 0
  );
end;
$$;

revoke all on function public.consume_delete_account_rate_limit(uuid, integer) from public, anon, authenticated;
grant execute on function public.consume_delete_account_rate_limit(uuid, integer) to service_role;
