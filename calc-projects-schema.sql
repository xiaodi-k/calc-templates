-- Versioned, shared calculation inputs. Only the calc-projects function calls this API.
-- Deploy once as an additive migration, independent of feedback.
create schema calc_archive;
revoke all on schema calc_archive from public, anon, authenticated;
grant usage on schema calc_archive to service_role;

create table calc_archive.snapshots (
  id uuid primary key default gen_random_uuid(),
  module text not null check (module in ('wind','glass','mullion','rib','transom','ig','impact','steel','base','tables','embed')),
  name text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  revision integer not null check (revision > 0),
  created_at timestamptz not null default clock_timestamp(),
  template text not null check (char_length(template) between 1 and 32),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 49152),
  unique(module,name,revision)
);
alter table calc_archive.snapshots enable row level security;
revoke all on calc_archive.snapshots from public, anon, authenticated, service_role;
grant select,insert on calc_archive.snapshots to service_role;

create table calc_archive.write_limits (
  fingerprint text primary key,
  bucket timestamptz not null,
  hits integer not null
);
alter table calc_archive.write_limits enable row level security;
revoke all on calc_archive.write_limits from public, anon, authenticated, service_role;
grant select,insert,update,delete on calc_archive.write_limits to service_role;

create function public.calc_project_request(
  p_action text, p_module text, p_name text default '', p_skip integer default 0,
  p_id uuid default null, p_template text default null, p_payload jsonb default null,
  p_fingerprint text default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  rec calc_archive.snapshots%rowtype;
  items jsonb;
  num integer;
begin
  if p_action='save' then
    if p_fingerprint is null or length(p_fingerprint)<>64 then raise exception 'missing write limit'; end if;
    delete from calc_archive.write_limits where bucket < now()-interval '1 day';
    insert into calc_archive.write_limits as w(fingerprint,bucket,hits)
      values(p_fingerprint, date_trunc('minute',now()), 1)
      on conflict(fingerprint) do update set bucket=excluded.bucket,
        hits=case when w.bucket=excluded.bucket then w.hits+1 else 1 end returning hits into num;
    if num > 24 then return '{"error":"rate"}'::jsonb; end if;
    -- Serialise appends for this module/name, including the first save.
    perform pg_advisory_xact_lock(hashtext(p_module),hashtext(p_name));
    select coalesce(max(revision),0)+1 into num from calc_archive.snapshots where module=p_module and name=p_name;
    insert into calc_archive.snapshots(module,name,revision,template,payload)
      values(p_module,p_name,num,p_template,p_payload) returning * into rec;
    return to_jsonb(rec)-'payload';
  elsif p_action='load' then
    select * into rec from calc_archive.snapshots where module=p_module and id=p_id;
    if not found then return '{"error":"missing"}'::jsonb; end if;
    return to_jsonb(rec);
  elsif p_action='list' then
    select jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id) into items from (
      select * from (
        select distinct on (name) id,name,revision,template,created_at
        from calc_archive.snapshots where module=p_module and strpos(lower(name),lower(p_name))>0
        order by name,revision desc
      ) latest order by created_at desc,id limit 11 offset p_skip
    ) q;
  elsif p_action='history' then
    select jsonb_agg(to_jsonb(q) order by q.revision desc) into items from (
      select id,name,revision,template,created_at from calc_archive.snapshots
      where module=p_module and name=p_name order by revision desc limit 11 offset p_skip
    ) q;
  else raise exception 'unknown action';
  end if;
  return jsonb_build_object('items',coalesce(items,'[]'::jsonb));
end $$;
revoke all on function public.calc_project_request(text,text,text,integer,uuid,text,jsonb,text) from public, anon, authenticated;
grant execute on function public.calc_project_request(text,text,text,integer,uuid,text,jsonb,text) to service_role;
