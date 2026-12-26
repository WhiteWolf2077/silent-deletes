// node test.mjs   the sample app has one button that lies, one that works, one that notices, and one nobody can reach
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { check } from './silent.mjs'; import { split } from './db.mjs';

assert.deepEqual(split("select 'a;b'; create function f() as $$ x; y; $$; select 1"), ["select 'a;b'", 'create function f() as $$ x; y; $$', 'select 1']);

const r = await check('sample'), [lie, notices] = r.found;
assert.equal(r.calls, 3); assert.equal(r.looks, 1); assert.equal(r.found.length, 2);
assert.deepEqual([lie.file, lie.table, lie.cmd, lie.notices, lie.rows, lie.left, lie.withFix], ['src/pages/Requests.tsx', 'requests', 'delete', false, 0, 1, 1]);
assert.deepEqual([notices.table, notices.cmd, notices.notices], ['invoices', 'update', true]);

// with the suggested rule as a new migration the finding is gone
const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'silent-')).replaceAll('\\', '/');
fs.cpSync('sample', copy, { recursive: true }); fs.writeFileSync(copy + '/supabase/migrations/20260102000000_fix.sql', lie.fix.sql);
assert.equal((await check(copy)).found.some(x => x.table === 'requests'), false);
fs.rmSync(copy, { recursive: true }); console.log('ok');
