-- RLS: every table has RLS enabled. No client-side INSERT/UPDATE/DELETE
-- policies exist anywhere -- every write happens server-side (the ML
-- service via its own direct Postgres connection, which uses a role that
-- bypasses RLS by design; see app/db.py). Reads are split per the brief's
-- public/admin distinction: public-facing reference and result data is
-- readable by anon + authenticated, while prediction_history, dataset
-- uploads, and the audit log require a signed-in session (admin-only
-- enforcement itself happens in the edge functions, not here, since the
-- ML service's own DB writes bypass RLS anyway).

alter table provinces enable row level security;
alter table district_municipalities enable row level security;
alter table municipalities enable row level security;
alter table stations enable row level security;
alter table crime_categories enable row level security;
alter table crime_records enable row level security;
alter table station_population enable row level security;
alter table predictions enable row level security;
alter table prediction_history enable row level security;
alter table dataset_uploads enable row level security;
alter table audit_log enable row level security;
alter table profiles enable row level security;

create policy "public read" on provinces for select to anon, authenticated using (true);
create policy "public read" on district_municipalities for select to anon, authenticated using (true);
create policy "public read" on municipalities for select to anon, authenticated using (true);
create policy "public read" on stations for select to anon, authenticated using (true);
create policy "public read" on crime_categories for select to anon, authenticated using (true);
create policy "public read" on crime_records for select to anon, authenticated using (true);
create policy "public read" on station_population for select to anon, authenticated using (true);
create policy "public read" on predictions for select to anon, authenticated using (true);

create policy "authenticated read" on prediction_history for select to authenticated using (true);
create policy "authenticated read" on dataset_uploads for select to authenticated using (true);
create policy "authenticated read" on audit_log for select to authenticated using (true);

-- Users can only read their own profile row (used by the frontend to know
-- whether to show the Admin section); admin-only enforcement for actual
-- privileged actions happens in the edge functions via a service-role
-- lookup, not through this policy.
create policy "read own profile" on profiles for select to authenticated using (id = auth.uid());
