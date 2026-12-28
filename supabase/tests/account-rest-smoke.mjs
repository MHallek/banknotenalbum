// Only run against your disposable test project. Use short-lived fixture tokens, not credentials from real users.
// node --env-file=/outside/the/repo/banknote-test.env supabase/tests/account-rest-smoke.mjs
import assert from 'node:assert/strict';
const env = process.env;
const base = new URL(env.BANKNOTE_TEST_URL || 'https://example.invalid');
const apikey = env.BANKNOTE_TEST_PUBLISHABLE;
const tokenA = env.BANKNOTE_TEST_A;
const tokenB = env.BANKNOTE_TEST_B;
const tokenAdmin = env.BANKNOTE_TEST_ADMIN;
const note = env.BANKNOTE_TEST_B_NOTE;
if (env.BANKNOTE_TEST_ONLY !== 'yes' || base.protocol !== 'https:' || !/^sb_publishable_/.test(apikey ?? '') ||
    !tokenA || !tokenB || !tokenAdmin || !/^[a-zA-Z0-9_-]{1,80}$/.test(note ?? '')) throw Error('Testwerte fehlen. Nur ein Wegwerfprojekt verwenden.');
async function call(path, token, { method='GET', payload }={}) {
  const res = await fetch(new URL(path,base), { method, redirect:'error', credentials:'omit',
    headers:{ apikey, ...(token?{Authorization:`Bearer ${token}`} : {}),
      ...(method!=='GET'?{'Content-Type':'application/json',Prefer:'return=representation'}:{}) },
    body: payload===undefined?undefined:JSON.stringify(payload), signal:AbortSignal.timeout(15_000) });
  return { status:res.status, body:await res.json().catch(()=>null) };
}
const ids=[];
for (const token of [tokenA,tokenB,tokenAdmin]) {
  const auth=await call('/auth/v1/user',token);
  assert.equal(auth.status,200,'Gültige kurzlebige Test-Tokens werden benötigt');
  assert.match(auth.body?.id, /^[0-9a-f-]{36}$/i);
  ids.push(auth.body.id);
}
assert.equal(new Set(ids).size,3,'Drei verschiedene Testkonten verwenden');
const search = new URLSearchParams({ select:'id,owner_id',owner_id:`eq.${ids[1]}`,id:`eq.${note}` });
const path = `/rest/v1/banknote_notes?${search}`;
const b = await call(path,tokenB);
assert.equal(b.status,200); assert.equal(b.body?.length,1,'Ein bekannter Testschein muss bei Nutzer B existieren');
const a = await call(path,tokenA);
assert.equal(a.status,200); assert.deepEqual(a.body,[],'Nutzer A darf keine Zeile von B lesen');
const admin = await call(path,tokenAdmin);
assert.equal(admin.status,200); assert.equal(admin.body?.length,1,'Admin mit TOTP darf lesend zugreifen');
const noWrite = await call(path,tokenAdmin,{method:'PATCH',payload:{id:note}});
assert.equal(noWrite.status,403,'Direkter PATCH muss durch Datenbankrechte abgewiesen werden');
const profile = await call('/rest/v1/rpc/banknote_profile',tokenA,{method:'POST',payload:{}});
assert.equal(profile.status,200); assert.ok(!Object.hasOwn(profile.body,'workspace'));
const edge = '/functions/v1/banknote-account';
for (const token of [undefined,tokenA]) {
  const resp = await call(edge,token,{method:'POST',payload:{action:'list',role:'admin'}});
  assert.equal(resp.status,404); assert.deepEqual(resp.body,{message:'Nicht gefunden.'});
}
const adminList = await call(edge,tokenAdmin,{method:'POST',payload:{action:'list',page:0}});
assert.equal(adminList.status,200); assert.ok(Array.isArray(adminList.body?.rows));
console.log('OK: direkte REST-Isolation, Admin-Lesezugriff, verweigerter PATCH und Edge-Autorisierung.');
