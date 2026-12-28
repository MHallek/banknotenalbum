import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
const source = readFileSync(new URL('../supabase/functions/banknote-account/index.ts', import.meta.url),'utf8').replace(/^import .+;\n/,'');
const code = stripTypeScriptTypes(source);
const USER = '00000000-0000-4000-8000-000000000001';
const TARGET = '00000000-0000-4000-8000-000000000002';
const SESSION = '00000000-0000-4000-8000-000000000003';
const token = (sig='good') => `e30.${Buffer.from(JSON.stringify({ session_id:SESSION })).toString('base64url')}.${sig}`;
const host = 'https://example.github.io';
function fixture({ admin=false, eligible=false, protectedTarget=false, deleteError=false }={}) {
  const calls=[]; let handler;
  const env = { SUPABASE_URL:'https://demo.supabase.co', BANKNOTE_SITE_URL:`${host}/banknotenalbum/`, SUPABASE_PUBLISHABLE_KEY:'publishable-test', SUPABASE_SECRET_KEY:'private-fixture' };
  function createClient(_url,key,config) {
    const elevated = key === env.SUPABASE_SECRET_KEY; calls.push(elevated?'client:privileged':'client:public');
    return {
      auth: { getUser: async t => { calls.push('auth:verify'); assert.equal(config.global.headers.Authorization,`Bearer ${t}`); return t===token()?{ data:{ user:{ id:USER } } }:{ error:{} }; },
        resetPasswordForEmail: async (email,options) => { calls.push(['auth:reset',email,options.redirectTo]); return { error:null }; },
        admin: { deleteUser: async (id,soft) => { assert.ok(elevated); calls.push(['auth:delete',id,soft]); return {error:deleteError?{code:'unexpected_failure'}:null}; } } },
      rpc: async (name,body) => {
        calls.push([name,body]);
        if (name==='banknote_admin_check') return { data:admin };
        if (name==='banknote_can_delete_self') return { data:eligible };
        if (name==='banknote_admin_list') return { data:{ total:1,rows:[{id:TARGET}] } };
        if (name==='banknote_account_operation') {
          assert.ok(elevated); assert.equal(body.p_actor, USER); assert.equal(body.p_session, SESSION);
          return protectedTarget?{error:{code:'PT404'}}:{data:{email:'test@example.invalid',name:'Test'}};
        }
        throw new Error('unexpected rpc');
      },
      from(table) { assert.ok(elevated); assert.equal(table,'banknote_admin_audit'); return {insert:async values => (calls.push(['audit',values]), {error:null})}; },
    };
  }
  runInNewContext(code,{ Deno:{env:{get:k=>env[k]},serve: fn=>{handler=fn;}}, createClient, Response, Request, Headers, URL, TextDecoder, atob });
  function request(body, { auth=token(), origin=host }={}) {
    return handler(new Request('https://demo.supabase.co/functions/v1/banknote-account', {method:'POST',
      headers:{'content-type':'application/json',origin,...(auth?{authorization:`Bearer ${auth}`}:{})},body:JSON.stringify(body)}));
  }
  return {calls,request};
}

test('Edge: no token, invalid verification or another origin never opens a privileged client', async () => {
  const f=fixture({admin:true});
  assert.equal((await f.request({action:'list'},{auth:''})).status,404);
  assert.equal((await f.request({action:'list'},{auth:token('fake')})).status,404);
  assert.equal((await f.request({action:'list'},{origin:'https://other.example'})).status,404);
  assert.ok(!f.calls.includes('client:privileged'));
});
test('Edge: normal or demoted user gets indistinguishable 404 on all admin actions', async () => {
  const f=fixture();
  for (const action of ['list','audit','view','invite','rename','email-request','block','unblock','reset','delete','nonexistent','role']) {
    const result=await f.request({action,role:'admin',target:TARGET,confirm:'LÖSCHEN'});
    assert.equal(result.status,404); assert.deepEqual(await result.json(),{message:'Nicht gefunden.'});
  }
  assert.ok(!f.calls.includes('client:privileged'));
});
test('Edge: filtered list forwards parameters with caller privileges, not service role', async () => {
  const f=fixture({admin:true}); const result=await f.request({action:'list',page:2,search:'Test',role:'user',sort:'seen',status:'offline'});
  assert.equal(result.status,200); assert.equal(result.headers.get('Cache-Control'),'no-store');
  const args=f.calls.find(x=>Array.isArray(x)&&x[0]==='banknote_admin_list')?.[1];
  assert.equal(args.p_page,2); assert.equal(args.p_search,'Test'); assert.equal(args.p_status,'offline');
  assert.ok(!f.calls.includes('client:privileged'));
});
test('Edge: destructive action fails on protected target and invalid confirmation', async () => {
  const f=fixture({admin:true,protectedTarget:true});
  assert.equal((await f.request({action:'delete',target:USER,confirm:'LÖSCHEN'})).status,404);
  assert.equal((await f.request({action:'delete',target:TARGET})).status,400);
  assert.ok(!f.calls.some(x=>Array.isArray(x)&&x[0]==='auth:delete'));
});
test('Edge: self-delete requires proof; target from verified identity, not the body', async () => {
  const denied=fixture();
  assert.equal((await denied.request({action:'self-delete',target:TARGET,confirm:'LÖSCHEN'})).status,404);
  const allowed=fixture({eligible:true});
  assert.equal((await allowed.request({action:'self-delete',target:TARGET,confirm:'LÖSCHEN'})).status,200);
  assert.deepEqual(allowed.calls.find(x=>Array.isArray(x)&&x[0]==='auth:delete'),['auth:delete',USER,false]);
});
test('Edge: reset sent through Auth to DB-resolved email; response has no recovery URL', async () => {
  const f=fixture({admin:true}); const result=await f.request({action:'reset',target:TARGET,value:'forged@example.invalid'});
  assert.equal(result.status,200); assert.deepEqual(await result.json(),{ok:true});
  assert.deepEqual(f.calls.find(x=>Array.isArray(x)&&x[0]==='auth:reset'),['auth:reset','test@example.invalid',`${host}/banknotenalbum/`]);
});
test('Edge: database guard precedes hard delete and failure is audited', async () => {
  const f=fixture({admin:true,deleteError:true});
  assert.equal((await f.request({action:'delete',target:TARGET,confirm:'LÖSCHEN'})).status,503);
  const names=f.calls.filter(Array.isArray).map(x=>x[0]);
  assert.ok(names.indexOf('banknote_account_operation') < names.indexOf('auth:delete'));
  assert.equal(f.calls.find(x=>Array.isArray(x)&&x[0]==='audit')[1].action,'delete-failed');
});
