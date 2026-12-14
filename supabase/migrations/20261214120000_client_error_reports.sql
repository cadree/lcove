-- EE-61: client crash reports. The report-client-error function (service role)
-- stores each report, groups by fingerprint, and decides whether the group is
-- worth one alert to the crash-alert webhook. Clients cannot read or write any
-- of this: RLS is on with no policies, and the functions are service_role only.

create table if not exists public.client_error_groups (
  fingerprint text primary key,
  message text not null,
  stack_snippet text,
  route text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  event_count bigint not null default 0,
  app_versions text[] not null default '{}',
  platforms text[] not null default '{}',
  forwarded_ok_at timestamptz,
  forwarded_ok_count bigint not null default 0,
  last_forward_attempt_at timestamptz
);

create table if not exists public.client_error_events (
  id bigint generated always as identity primary key,
  fingerprint text not null references public.client_error_groups (fingerprint) on delete cascade,
  source text not null,
  stack text,
  app_version text,
  platform text,
  user_id uuid,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index if not exists client_error_events_fingerprint_idx on public.client_error_events (fingerprint);
create index if not exists client_error_events_created_idx on public.client_error_events (created_at);
create index if not exists client_error_events_ip_idx on public.client_error_events (ip_hash, created_at);

create table if not exists public.client_error_forwards (
  id bigint generated always as identity primary key,
  fingerprint text not null,
  attempted_at timestamptz not null default now(),
  http_status integer,
  ok boolean
);
create index if not exists client_error_forwards_attempted_idx on public.client_error_forwards (attempted_at);

alter table public.client_error_groups enable row level security;
alter table public.client_error_events enable row level security;
alter table public.client_error_forwards enable row level security;
revoke all on public.client_error_groups, public.client_error_events, public.client_error_forwards from anon, authenticated;

-- Records one report. Returns {status, forward, reason, forward_id, group}.
-- status: recorded | rate_limited | dropped.
-- Forward rule: a group never alerted (or whose alert failed, retried after 10 minutes),
-- or a group that has grown 10x since its last good alert (at least 1 hour apart).
-- p_daily_cap bounds alert attempts across all groups in a rolling 24 hours; 0 turns alerts off.
create or replace function public.record_client_error(
  p_fingerprint text,
  p_message text,
  p_stack text,
  p_route text,
  p_source text,
  p_app_version text,
  p_platform text,
  p_user_id uuid,
  p_ip_hash text,
  p_daily_cap integer default 20
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  g public.client_error_groups%rowtype;
  v_forward boolean := false;
  v_reason text;
  v_forward_id bigint;
begin
  if (select count(*) from client_error_events where ip_hash = p_ip_hash and created_at > now() - interval '10 minutes') >= 30 then
    return jsonb_build_object('status', 'rate_limited', 'forward', false);
  end if;
  if (select count(*) from client_error_events where created_at > now() - interval '1 hour') >= 5000 then
    return jsonb_build_object('status', 'dropped', 'forward', false);
  end if;

  insert into client_error_groups as t (fingerprint, message, stack_snippet, route, event_count, app_versions, platforms)
  values (p_fingerprint, p_message, left(p_stack, 1200), p_route, 1, array[p_app_version], array[p_platform])
  on conflict (fingerprint) do update set
    last_seen = now(),
    event_count = t.event_count + 1,
    app_versions = case
      when p_app_version = any (t.app_versions) or cardinality(t.app_versions) >= 20 then t.app_versions
      else t.app_versions || p_app_version end,
    platforms = case when p_platform = any (t.platforms) then t.platforms else t.platforms || p_platform end
  returning * into g;

  insert into client_error_events (fingerprint, source, stack, app_version, platform, user_id, ip_hash)
  values (p_fingerprint, p_source, p_stack, p_app_version, p_platform, p_user_id, p_ip_hash);

  if g.event_count = 1 then
    delete from client_error_events where created_at < now() - interval '30 days';
    delete from client_error_forwards where attempted_at < now() - interval '30 days';
    delete from client_error_groups where last_seen < now() - interval '90 days';
  end if;

  if p_daily_cap > 0 and (g.last_forward_attempt_at is null or g.last_forward_attempt_at < now() - interval '10 minutes') then
    if g.forwarded_ok_at is null then
      v_forward := true;
      v_reason := case when g.last_forward_attempt_at is null then 'new' else 'retry' end;
    elsif g.event_count >= greatest(g.forwarded_ok_count, 1) * 10 and g.forwarded_ok_at < now() - interval '1 hour' then
      v_forward := true;
      v_reason := 'spike';
    end if;

    if v_forward then
      perform pg_advisory_xact_lock(hashtext('client_error_forward'));
      if (select count(*) from client_error_forwards where attempted_at > now() - interval '24 hours') >= p_daily_cap then
        v_forward := false;
        v_reason := 'daily_cap';
      else
        insert into client_error_forwards (fingerprint) values (p_fingerprint) returning id into v_forward_id;
        update client_error_groups set last_forward_attempt_at = now() where fingerprint = p_fingerprint;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'status', 'recorded',
    'forward', v_forward,
    'reason', v_reason,
    'forward_id', v_forward_id,
    'group', case when v_forward then jsonb_build_object(
      'fingerprint', g.fingerprint,
      'message', g.message,
      'stack_snippet', g.stack_snippet,
      'route', g.route,
      'app_versions', g.app_versions,
      'platforms', g.platforms,
      'event_count', g.event_count,
      'distinct_users', (select count(distinct user_id) from client_error_events where fingerprint = p_fingerprint),
      'first_seen', g.first_seen,
      'last_seen', g.last_seen
    ) end
  );
end;
$$;

-- Marks the outcome of one alert attempt. A 2xx makes the group "alerted";
-- anything else leaves it eligible for a retry.
create or replace function public.client_error_forward_result(p_forward_id bigint, p_status integer)
returns void
language plpgsql
set search_path = public
as $$
begin
  update client_error_forwards set http_status = p_status, ok = (p_status between 200 and 299) where id = p_forward_id;
  if p_status between 200 and 299 then
    update client_error_groups g
    set forwarded_ok_at = now(), forwarded_ok_count = g.event_count
    from client_error_forwards f
    where f.id = p_forward_id and g.fingerprint = f.fingerprint;
  end if;
end;
$$;

revoke all on function public.record_client_error(text, text, text, text, text, text, text, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.client_error_forward_result(bigint, integer) from public, anon, authenticated;
grant execute on function public.record_client_error(text, text, text, text, text, text, text, uuid, text, integer) to service_role;
grant execute on function public.client_error_forward_result(bigint, integer) to service_role;
