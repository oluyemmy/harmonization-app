-- Run in the Supabase SQL Editor for a development environment.
-- Before production, add auth-based officer/LGA policies and review health-data privacy requirements.

create extension if not exists pgcrypto;

create table if not exists public.source_cases (
  commtb_id text primary key,
  original_surname text not null default '',
  original_othernames text not null default '',
  age integer,
  gender text,
  state_name text,
  lga_name text not null,
  ward_name text,
  presumptive_status text,
  test_method text,
  test_result text,
  intervention_type text,
  ctw_name text not null,
  date_created date,
  source_hash text,
  last_synced_at timestamptz not null default now(),
  is_active boolean not null default true
);

create table if not exists public.ctw_monthly_summary (
  summary_id uuid primary key default gen_random_uuid(),
  reporting_month date not null,
  ctw_name text not null,
  lga_name text not null,
  total_screened integer not null default 0,
  total_presumptive integer not null default 0,
  total_cases integer not null default 0,
  source_updated_at timestamptz not null default now(),
  unique (reporting_month, lga_name, ctw_name)
);

create table if not exists public.facilities (
  facility_id uuid primary key default gen_random_uuid(),
  facility_name text not null,
  facility_type text,
  lga_name text not null,
  state_name text,
  ward_name text,
  source_key text unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.harmonization_sessions (
  session_id uuid primary key default gen_random_uuid(),
  reporting_month date not null,
  lga_name text not null,
  ctw_name text not null,
  total_screened integer not null default 0,
  total_presumptive integer not null default 0,
  total_cases integer not null default 0,
  harm_presumptive integer not null default 0,
  harm_cases integer not null default 0,
  status text not null default 'draft' check (status in ('draft','submitted','returned','reopened')),
  submitted_by uuid references auth.users(id),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (reporting_month, lga_name, ctw_name)
);

create table if not exists public.harmonization_cases (
  harmonization_case_id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.harmonization_sessions(session_id) on delete cascade,
  commtb_id text not null references public.source_cases(commtb_id),
  original_surname text not null default '',
  original_othernames text not null default '',
  corrected_surname text not null default '',
  corrected_othernames text not null default '',
  facility_id uuid references public.facilities(facility_id),
  facility_name_snapshot text,
  verified boolean not null default false,
  review_notes text not null default '',
  updated_at timestamptz not null default now(),
  unique (session_id, commtb_id)
);

create table if not exists public.submission_audit (
  audit_id uuid primary key default gen_random_uuid(),
  session_id uuid references public.harmonization_sessions(session_id),
  user_id uuid references auth.users(id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Atomic save function. Caller must be authenticated and authorised before production.
create or replace function public.save_harmonization_submission(
  p_reporting_month date,
  p_lga_name text,
  p_ctw_name text,
  p_total_screened integer,
  p_total_presumptive integer,
  p_total_cases integer,
  p_harm_presumptive integer,
  p_harm_cases integer,
  p_status text,
  p_cases jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_id uuid;
  v_case jsonb;
  v_facility_id uuid;
  v_facility_name text;
begin
  if p_status not in ('draft','submitted') then
    raise exception 'Invalid status';
  end if;

  insert into harmonization_sessions (
    reporting_month, lga_name, ctw_name, total_screened, total_presumptive,
    total_cases, harm_presumptive, harm_cases, status, submitted_at, updated_at
  ) values (
    date_trunc('month', p_reporting_month)::date, p_lga_name, p_ctw_name,
    p_total_screened, p_total_presumptive, p_total_cases, p_harm_presumptive,
    p_harm_cases, p_status,
    case when p_status = 'submitted' then now() else null end, now()
  )
  on conflict (reporting_month, lga_name, ctw_name) do update set
    total_screened = excluded.total_screened,
    total_presumptive = excluded.total_presumptive,
    total_cases = excluded.total_cases,
    harm_presumptive = excluded.harm_presumptive,
    harm_cases = excluded.harm_cases,
    status = excluded.status,
    submitted_at = case when excluded.status = 'submitted' then now() else null end,
    updated_at = now()
  returning session_id into v_session_id;

  for v_case in select * from jsonb_array_elements(p_cases)
  loop
    v_facility_name := nullif(v_case->>'facility_name','');
    v_facility_id := null;

    if v_facility_name is not null then
      select facility_id into v_facility_id
      from facilities
      where facility_name = v_facility_name and lga_name = p_lga_name and is_active = true
      limit 1;
    end if;

    insert into harmonization_cases (
      session_id, commtb_id, original_surname, original_othernames,
      corrected_surname, corrected_othernames, facility_id, facility_name_snapshot,
      verified, review_notes, updated_at
    ) values (
      v_session_id, v_case->>'commtb_id',
      coalesce(v_case->>'original_surname',''), coalesce(v_case->>'original_othernames',''),
      coalesce(v_case->>'corrected_surname',''), coalesce(v_case->>'corrected_othernames',''),
      v_facility_id, v_facility_name,
      coalesce((v_case->>'verified')::boolean,false), coalesce(v_case->>'review_notes',''), now()
    )
    on conflict (session_id, commtb_id) do update set
      original_surname = excluded.original_surname,
      original_othernames = excluded.original_othernames,
      corrected_surname = excluded.corrected_surname,
      corrected_othernames = excluded.corrected_othernames,
      facility_id = excluded.facility_id,
      facility_name_snapshot = excluded.facility_name_snapshot,
      verified = excluded.verified,
      review_notes = excluded.review_notes,
      updated_at = now();
  end loop;

  insert into submission_audit(session_id, action, details)
  values (v_session_id, case when p_status = 'submitted' then 'submitted' else 'draft_saved' end,
    jsonb_build_object('lga', p_lga_name, 'ctw', p_ctw_name, 'month', p_reporting_month, 'case_count', jsonb_array_length(p_cases)));

  return v_session_id;
end;
$$;

-- Keep internal tables inaccessible to anonymous clients by default.
alter table public.source_cases enable row level security;
alter table public.ctw_monthly_summary enable row level security;
alter table public.facilities enable row level security;
alter table public.harmonization_sessions enable row level security;
alter table public.harmonization_cases enable row level security;
alter table public.submission_audit enable row level security;

revoke all on public.source_cases from anon, authenticated;
revoke all on public.ctw_monthly_summary from anon, authenticated;
revoke all on public.facilities from anon, authenticated;
revoke all on public.harmonization_sessions from anon, authenticated;
revoke all on public.harmonization_cases from anon, authenticated;
revoke all on public.submission_audit from anon, authenticated;

grant execute on function public.save_harmonization_submission(date,text,text,integer,integer,integer,integer,integer,text,jsonb) to service_role;
