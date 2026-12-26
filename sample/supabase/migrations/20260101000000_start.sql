-- A small booking app the way an AI builder writes it: the rules came first, the delete button a week later.
create table public.requests (id uuid primary key default gen_random_uuid(), customer_id uuid not null, title text not null, status text not null default 'open' check (status in ('open', 'done')));
alter table public.requests enable row level security;
create policy "Customers see their requests" on public.requests for select to authenticated using (auth.uid() = customer_id);
create policy "Customers add requests" on public.requests for insert to authenticated with check (auth.uid() = customer_id);
create policy "Customers change their requests" on public.requests for update to authenticated using (auth.uid() = customer_id);

create table public.notes (id uuid primary key default gen_random_uuid(), user_id uuid not null, body text not null);
alter table public.notes enable row level security;
create policy "Own notes" on public.notes for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table public.invoices (id uuid primary key default gen_random_uuid(), user_id uuid not null, paid boolean not null default false);
alter table public.invoices enable row level security;
create policy "Own invoices" on public.invoices for select to authenticated using (auth.uid() = user_id);
