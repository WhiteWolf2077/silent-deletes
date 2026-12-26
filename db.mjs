// Runs a project's migrations in an in-memory Postgres, statement by statement, and reads what every table allows afterwards.
// Nothing here talks to a network or to the project's real database.
import fs from 'node:fs'; import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
const has = n => fs.existsSync(new URL(`./node_modules/@electric-sql/pglite/dist/contrib/${n}.js`, import.meta.url));
const ext = {}; for (const n of ['uuid_ossp', 'pg_trgm', 'citext', 'pgcrypto', 'btree_gist', 'unaccent', 'fuzzystrmatch', 'hstore']) if (has(n)) ext[n] = (await import(`@electric-sql/pglite/contrib/${n}`))[n];

export function split(sql) { // statements, aware of quotes, comments and $tag$ bodies
  const out = []; let s = 0, i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (c === '-' && sql[i + 1] === '-') { const e = sql.indexOf('\n', i); i = e < 0 ? sql.length : e; }
    else if (c === '/' && sql[i + 1] === '*') { const e = sql.indexOf('*/', i + 2); i = e < 0 ? sql.length : e + 2; }
    else if (c === "'" || c === '"') { i++; while (i < sql.length && sql[i] !== c) i++; i++; } // '' simply opens the next piece
    else if (c === '$') { const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i, i + 40)); if (m) { const e = sql.indexOf(m[0], i + m[0].length); i = e < 0 ? sql.length : e + m[0].length; } else i++; }
    else if (c === ';') { out.push(sql.slice(s, i)); s = ++i; }
    else i++;
  }
  out.push(sql.slice(s)); return out.map(x => x.trim()).filter(Boolean);
}
// what a fresh Supabase project has before the first migration: roles, auth, storage, default grants
const PRELUDE = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role supabase_admin; create role authenticator; create role supabase_auth_admin; create role dashboard_user; create role supabase_storage_admin;
create schema auth; create schema storage; create schema extensions; create schema realtime; create schema vault; create schema cron; create schema net; create schema graphql_public;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, phone text, role text, aud text, encrypted_password text, raw_user_meta_data jsonb, raw_app_meta_data jsonb, created_at timestamptz default now(), updated_at timestamptz default now(), last_sign_in_at timestamptz, email_confirmed_at timestamptz, confirmed_at timestamptz, instance_id uuid, is_super_admin boolean, confirmation_token text, recovery_token text, banned_until timestamptz, deleted_at timestamptz, is_anonymous boolean);
create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.sub'', true), '''')::uuid';
create function auth.role() returns text language sql stable as 'select ''authenticated''::text'; create function auth.email() returns text language sql stable as 'select ''a@b.c''::text'; create function auth.jwt() returns jsonb language sql stable as 'select ''{}''::jsonb';
create table storage.buckets(id text primary key, name text, public boolean default false, owner uuid, file_size_limit bigint, allowed_mime_types text[], avif_autodetection boolean, created_at timestamptz default now(), updated_at timestamptz default now(), type text);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text, metadata jsonb, path_tokens text[], user_metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now(), last_accessed_at timestamptz, version text); alter table storage.objects enable row level security;
create function storage.foldername(n text) returns text[] language sql immutable as 'select string_to_array(n, ''/'')'; create function storage.filename(n text) returns text language sql immutable as 'select n'; create function storage.extension(n text) returns text language sql immutable as 'select n';
create publication supabase_realtime; create table realtime.messages(id uuid, topic text, extension text, payload jsonb, inserted_at timestamptz); alter table realtime.messages enable row level security;
create function cron.schedule(a text, b text, c text) returns bigint language sql as 'select 1::bigint'; create function cron.unschedule(a text) returns boolean language sql as 'select true';
grant usage on schema public, auth, storage to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant all on functions to anon, authenticated, service_role; alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
set search_path = public, extensions;`;

export async function replay(dir) {
  const db = await PGlite.create({ extensions: ext }); await db.exec(PRELUDE);
  const m = path.join(dir, 'supabase/migrations'), failed = []; let n = 0;
  for (const f of fs.readdirSync(m).filter(f => f.endsWith('.sql')).sort()) for (const q of split(fs.readFileSync(path.join(m, f), 'utf8').replace(/^\uFEFF/, '').replace(/\b(?:extensions\.|public\.)?(?:geography|geometry)\b\s*(?:\([^)]*\))?/gi, 'text').replace(/\b(?:extensions\.|public\.)?(?:vector|halfvec)\s*\(\s*\d+\s*\)/gi, 'text'))) {
    n++; try { await db.exec(q); } catch (e) { failed.push({ q: q.replace(/--[^\n]*/g, '').trim().slice(0, 400), e: String(e.message).slice(0, 120) }); try { await db.exec('rollback'); } catch {} await db.exec('set search_path = public, extensions'); }
  }
  const tables = (await db.query(`select c.relname t, c.relkind k, c.relrowsecurity rls, has_table_privilege('authenticated', c.oid, 'DELETE') gd, has_table_privilege('authenticated', c.oid, 'UPDATE') gu,
    coalesce((select json_agg(json_build_object('n', polname, 'c', polcmd, 'p', polpermissive, 'u', pg_get_expr(polqual, polrelid), 'r', (select array_agg(rolname) from pg_roles where oid = any(polroles)))) from pg_policy where polrelid = c.oid), '[]') pol
    from pg_class c where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v')`)).rows;
  return { db, n, failed, tables };
}
