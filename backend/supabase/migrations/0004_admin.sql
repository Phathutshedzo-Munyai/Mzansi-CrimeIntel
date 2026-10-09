-- Admin bookkeeping: dataset upload status, audit trail, and user roles.
-- profiles.role is what edge functions check to gate admin-only endpoints
-- (admin-retrain, admin-dataset) -- there is no other role/claim mechanism
-- in this project yet.

create table dataset_uploads (
  id uuid primary key default gen_random_uuid(),
  filename text not null,
  -- status values match app/main.py's exact db.update_dataset_upload() calls:
  -- 'pending' (on create), 'processed' (success), 'failed' (error).
  status text not null default 'pending' check (status in ('pending', 'processed', 'failed')),
  uploaded_by uuid references auth.users(id),
  uploaded_at timestamptz not null default now(),
  completed_at timestamptz,
  summary jsonb,
  error text
);

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  action text not null,
  target text,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create index idx_audit_log_created on audit_log(created_at desc);

-- Auto-create a profile row (default role 'user') whenever a new auth user
-- signs up, so requireAdmin() in edge functions never has to handle a
-- missing profile row for an otherwise-valid user.
create function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email);
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
