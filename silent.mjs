// Finds buttons that can't work: a screen deletes or changes rows in a table whose row-level security has no rule for that.
// The API answers such a call with "ok, 0 rows", so the app says "Deleted" and the row is still there.
//   node silent.mjs <project folder> [--json]
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { replay } from './db.mjs';

const CALL = /\.from\(\s*(['"`])(\w+)\1(?:\s+as\s+[\w.<>\[\]'"]+)?\s*\)\s*(?:as\s+any\s*\)\s*)?\.(delete|update)\(/g;
const LOOKS = /\.(select|single|maybeSingle)\(|count\s*:/; // the screen asks what came back
const E = ['', '.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts', '/index.jsx', '/index.js'];

function close(t, i) { // index after the bracket that closes the one at i
  for (let d = 0, q = null; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; }
    else if ('\'"`'.includes(c)) q = c;
    else if ('([{'.includes(c)) d++;
    else if (')]}'.includes(c) && --d === 0) return i + 1;
  }
  return i;
}
function chain(t, i) { // the whole .a().b() chain that starts with the bracket at i
  const s = i, dot = /\s*(?:\/\/[^\n]*\n\s*)*\.(\w+)\(/y; i = close(t, i);
  for (;;) { dot.lastIndex = i; const m = dot.exec(t); if (!m) return t.slice(s, i); i = close(t, dot.lastIndex - 1); }
}
function screens(dir) { // source files that can be reached from the app's start file; a page nobody links to has no button
  const src = path.posix.join(dir.replaceAll('\\', '/'), 'src'), T = new Map();
  for (const f of fs.readdirSync(src, { recursive: true })) if (/\.[tj]sx?$/.test(f)) T.set(src + '/' + f.replaceAll('\\', '/'), fs.readFileSync(path.join(src, f), 'utf8'));
  const seen = new Set([...T.keys()].filter(f => /\/src\/((main|index|App|router|routes?|entry-client|start|client)\.[tj]sx?$|(routes|app)\/)/.test(f)));
  if (!seen.size) return T;
  for (const f of seen) for (const [, s] of T.get(f).matchAll(/(?:from\s*|import\s*\(\s*|import\s+|require\(\s*)['"]([^'"]+)['"]/g)) {
    const p = s.startsWith('@/') ? src + s.slice(1) : s.startsWith('.') ? path.posix.join(path.posix.dirname(f), s) : null, g = p && E.map(e => p + e).find(x => T.has(x));
    if (g) seen.add(g); // a Set keeps growing while it is being walked
  }
  return new Map([...seen].map(f => [f, T.get(f)]));
}
const LETTER = { delete: 'd', update: 'w' };
const isOpen = (t, c) => t.pol.some(p => p.p && [c, '*'].includes(p.c) && (!p.r || p.r.some(r => r === 'anon' || r === 'authenticated'))
  && !/^\(*false\)*$/i.test(p.u ?? '') && !/^\(*(SELECT )?auth\.(role|jwt)\(\)[^=]*= 'service_role'(::text)?[^=]*$/i.test(p.u ?? ''));
const unsure = (failed, table, cmd) => failed.some(({ q, e }) => { // a rule for this table that could not be replayed here: say nothing about it
  const m = /create\s+policy\s+(?:if\s+not\s+exists\s+)?(?:"[^"]*"|\S+)\s+on\s+(?:"?public"?\.)?"?(\w+)"?(.*)/is.exec(q);
  if (m && m[1].toLowerCase() === table && !/already exists/.test(e)) { const f = /\bfor\s+(select|insert|update|delete|all)\b/i.exec(m[2].slice(0, 120)); return !f || ['all', cmd].includes(f[1].toLowerCase()); }
  return /^\s*(do\b|execute)/i.test(q) && /policy/i.test(q) && q.toLowerCase().includes(table);
});
function suggestion(t, table, cmd) { // the people who may change a row (or, failing that, see it) are the likely ones
  const p = ['w', '*', 'd', 'r'].map(c => t.pol.find(p => p.c === c && p.p && p.u && !/^\(*(true|false)\)*$/i.test(p.u) && (!p.r || p.r.includes('authenticated')))).find(Boolean);
  return p && { from: p.n, sql: `create policy "${cmd} for the same people" on public.${table} for ${cmd} to authenticated using (${p.u});` };
}
const U = '11111111-1111-4111-8111-111111111111', id = s => '"' + s.replaceAll('"', '""') + '"';
async function attempt(db, table, cmd, fix) { // one row that belongs to the signed-in user, the same command as that user, and a look at what is left
  const rows = async q => (await db.query(q)).rows, r = {}, T = `public.${id(table)}`;
  try {
    await db.exec(`begin; set local session_replication_role = replica`); // no triggers and no foreign keys while the row goes in
    for (const c of await rows(`select conname from pg_constraint where conrelid = '${T}'::regclass and contype = 'c'`)) await db.exec(`alter table ${T} drop constraint ${id(c.conname)}`);
    const cols = await rows(`select a.attname n, t.typname t, t.typtype k, t.typcategory cat, a.attnotnull nn, a.atthasdef d, a.attidentity i, a.attgenerated g, (select enumlabel from pg_enum where enumtypid = t.oid order by enumsortorder limit 1) e
      from pg_attribute a join pg_type t on t.oid = a.atttypid where a.attrelid = '${T}'::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum`);
    const val = c => c.t === 'uuid' ? `'${U}'` : c.k === 'e' ? `'${c.e.replaceAll("'", "''")}'` : c.cat === 'A' || c.t.startsWith('json') ? `'{}'` : c.cat === 'N' ? '1' : c.cat === 'B' ? 'true' : c.cat === 'D' ? (/^timetz?$/.test(c.t) ? `'10:00'` : 'now()') : c.cat === 'T' ? `'1 day'` : `'x'`;
    const use = cols.filter(c => !c.g && c.i !== 'a' && (c.t === 'uuid' || (c.nn && !c.d)));
    await db.exec(`insert into ${T} (${use.map(c => id(c.n))}) values (${use.map(val)}) on conflict do nothing; set local session_replication_role = origin; set local request.jwt.sub = '${U}'`);
    const c1 = id((use[0] ?? cols.find(c => c.d)).n), q = (cmd === 'delete' ? `delete from ${T}` : `update ${T} set ${c1} = ${c1}`) + ` where ${c1} is not null`; // the API always filters by a column, and that brings the read rules in
    const asUser = async () => { await db.exec('savepoint s; set local role authenticated'); try { const x = (await db.query(q)).affectedRows; await db.exec('reset role'); return x; } catch (e) { await db.exec('rollback to s'); return e.message; } };
    r.rows = await asUser(); r.left = (await rows(`select count(*)::int n from ${T}`))[0].n;
    if (fix) { await db.exec(fix); await db.exec('set local session_replication_role = replica'); r.withFix = await asUser(); }
  } catch (e) { r.untried = e.message; }
  await db.exec('rollback').catch(() => {}); return r;
}
export async function check(dir) {
  const { db, failed, tables } = await replay(dir), T = Object.fromEntries(tables.filter(t => t.k !== 'v').map(t => [t.t, t])), found = [], tried = {}; let calls = 0, looks = 0;
  await db.exec(`insert into auth.users(id, email) values ('${U}', 'a@b.c') on conflict do nothing`).catch(() => {}); // sign-up triggers of the project may refuse
  for (const [f, t] of screens(dir)) if (!/\.(test|spec)\.|__tests__|\/test\/|integrations\/supabase\/types/.test(f)) for (const m of t.matchAll(CALL)) {
    if (t.slice(t.lastIndexOf('\n', m.index) + 1, m.index).includes('//') || t.slice(Math.max(0, m.index - 25), m.index).includes('storage')) continue;
    const [, , table, cmd] = m, s = chain(t, m.index + m[0].length - 1), tab = T[table]; calls++; if (LOOKS.test(s)) looks++;
    if (!tab?.rls || isOpen(tab, LETTER[cmd]) || unsure(failed, table, cmd) || !tab[cmd === 'delete' ? 'gd' : 'gu']) continue;
    if (!tab.pol.some(p => 'r*'.includes(p.c) && !/^\(*false\)*$/i.test(p.u ?? ''))) continue; // nobody can read the table, so the screen has no row to press the button on
    const fix = suggestion(tab, table, cmd), a = tried[table + cmd] ??= await attempt(db, table, cmd, fix?.sql);
    if (typeof a.rows === 'string') continue; // refused with an error: loud, so the app can tell
    found.push({ file: f.slice(dir.length).replace(/^[\\/]+/, ''), line: t.slice(0, m.index).split('\n').length, table, cmd, notices: LOOKS.test(s), rules: tab.pol.map(p => p.n), fix, ...a });
  }
  await db.close(); return { calls, looks, statements: failed.length, found };
}
const DO = { delete: ['delete', 'deleted'], update: ['change', 'saved'] };
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = path.resolve(process.argv[2] ?? '.').replaceAll('\\', '/'), r = await check(dir);
  if (process.argv.includes('--json')) { process.stdout.write(JSON.stringify(r)); process.exit(0); }
  const bad = r.found.filter(x => !x.notices);
  for (const x of bad) {
    const [verb, done] = DO[x.cmd];
    console.log(`${x.file}:${x.line}  ${x.cmd} on "${x.table}"\n  The table has rules (${x.rules.map(n => `"${n}"`).join(', ')}), none of them lets anybody ${verb} a row.`);
    console.log(x.untried ? `  Not tried: ${x.untried}` : `  Tried as a signed-in user with a row of their own: no error, ${x.rows} rows ${done}, the row is ${x.cmd === 'delete' ? 'still there' : 'unchanged'}.`);
    console.log(`  In the screen: add .select() at the end of the call and show an error when nothing comes back.`);
    console.log(x.fix ? `  In the database, if the people from "${x.fix.from}" may ${verb} it too:\n    ${x.fix.sql}\n  ${x.withFix > 0 ? 'Tried with that rule: works.' : 'Not proven here: that rule depends on a role or on other tables.'}\n` : `  In the database: decide who may ${verb} it and add a rule for that.\n`);
  }
  console.log(`${r.calls} delete and update calls in screens people can reach, ${r.looks} of them check what came back. ${bad.length} can't work and don't notice.${r.statements ? ` (${r.statements} migration statements didn't run here. Tables whose rules were in them are left out.)` : ''}`);
  process.exit(bad.length ? 1 : 0);
}
