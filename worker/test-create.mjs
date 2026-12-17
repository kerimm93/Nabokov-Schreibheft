import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker from './worker.mjs';
const source='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const page='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const key='dummy-test-app-key-not-for-production-123456789';
const origin='https://example.github.io';
const endpoint='https://worker.example';
const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
let failJournal=false;
const journal={prepare(sql){return {bind(...params){return {
 first:async()=>db.prepare(sql).get(...params),
 run:async()=>{if(failJournal&&params[0]==='complete')throw Error('journal failure');return {meta:{changes:Number(db.prepare(sql).run(...params).changes)}}}
}}}}};
const env={NOTION_TOKEN:'dummy-token',APP_ACCESS_KEY:key,NOTION_DATA_SOURCE_ID:source,ALLOWED_ORIGINS:origin,SYNC_JOURNAL:journal};
const schema={id:source,properties:{
 Zettel:{id:'title',type:'title'},Art:{id:'kind',type:'select',select:{options:[{name:'Figur',id:'opt1'}]}},
 Zustand:{id:'state',type:'status',status:{options:[{name:'Roh / frei',id:'opt2'}]}},
 SID:{id:'sid',type:'rich_text'},Parent:{id:'parent',type:'relation'}
}};
let creates=0,calls=[],mode='ok',gate,entered;
globalThis.fetch=async (url,options)=>{
 assert.equal(options.headers.Authorization,'Bearer dummy-token');
 assert.equal(options.headers['Notion-Version'],'2026-12-01');
 if(url.endsWith('/data_sources/'+source))return Response.json(schema);
 assert.equal(url,'https://api.notion.com/v1/pages');assert.equal(options.method,'POST');
 creates++;calls.push(JSON.parse(options.body));
 if(mode==='transport')throw Error('response lost');
 if(mode==='rate')return new Response('{}',{status:429,headers:{'Retry-After':'2'}});
 if(mode==='denied')return new Response('{}',{status:403});
 if(mode==='invalid')return new Response('{}',{status:400});
 if(mode==='wait'){entered();await gate;}
 return Response.json({id:page});
};
const make=(i,more={})=>({jobId:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),sourceId:source,title:'[TEST] Lokal',body:'Zeile 1\n\n'+('🙂'.repeat(2500)),props:{Art:'Figur',Zustand:'Roh / frei'},...more});
const send=(body,opts={})=>worker.fetch(new Request(endpoint+'/notes',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+(opts.key||key),'Content-Type':'application/json'},body:JSON.stringify(body)}),opts.env||env);
let job=make(1);
let res=await send(job);assert.equal(res.status,200);assert.equal((await res.json()).pageId,page);
assert.equal(creates,1);assert.deepEqual(calls[0].parent,{type:'data_source_id',data_source_id:source});
assert.equal(calls[0].properties.kind.select.id,'opt1');assert.equal(calls[0].properties.state.status.id,'opt2');
assert.equal(calls[0].children[0].paragraph.rich_text.map(t=>t.text.content).join(''),job.body);
assert.ok(calls[0].children[0].paragraph.rich_text.every(t=>t.text.content.length<=1900));
assert.equal((await send(job)).status,200);assert.equal(creates,1);
assert.equal((await send({...job,body:'changed'})).status,409);assert.equal(creates,1);
assert.equal((await send(make(2,{sourceId:page}))).status,400);
assert.equal((await send(make(2,{props:{Art:'unknown'}}))).status,400);
assert.equal((await send(make(2,{props:{Parent:page}}))).status,400);
assert.equal((await send(make(2),{key:'invalid'})).status,401);
assert.equal((await send(make(2),{env:{...env,SYNC_JOURNAL:undefined}})).status,405);assert.equal(creates,1);
mode='transport';job=make(3);assert.equal((await send(job)).status,409);mode='ok';
assert.equal((await send(job)).status,409);assert.equal(creates,2);
mode='rate';job=make(4);res=await send(job);assert.equal(res.status,429);assert.equal((await res.json()).retryAfter,2);
mode='ok';assert.equal((await send(job)).status,200);assert.equal((await send(job)).status,200);assert.equal(creates,4);
mode='denied';job=make(5);assert.equal((await send(job)).status,403);mode='ok';assert.equal((await send(job)).status,200);assert.equal(creates,6);
mode='invalid';job=make(6);assert.equal((await send(job)).status,400);mode='ok';assert.equal((await send(job)).status,409);assert.equal(creates,7);
mode='wait';job=make(7);let release;gate=new Promise(r=>release=r);const started=new Promise(r=>entered=r);
const first=send(job);await started;assert.equal((await send(job)).status,409);release();assert.equal((await first).status,200);assert.equal((await send(job)).status,200);assert.equal(creates,8);
mode='ok';failJournal=true;job=make(8);assert.equal((await send(job)).status,409);failJournal=false;assert.equal((await send(job)).status,409);assert.equal(creates,9);
// Exercise the actual browser outbox functions after serialization / simulated reload.
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const code=html.split('/* BEGIN notion outbox: explicit, immutable target-bound jobs */')[1].split('/* END notion outbox */')[0];
let loseResponse=true;
const context=vm.createContext({clone:structuredClone,now:()=>new Date().toISOString(),normalizedId:x=>String(x||'').replace(/-/g,'').toLowerCase(),AbortSignal,Date,fetch:async(url,options)=>{
 const response=await worker.fetch(new Request(url,{...options,headers:{...options.headers,Origin:origin}}),env);
 if(loseResponse){loseResponse=false;throw Error('browser lost response');}return response;
}});
vm.runInContext(code,context);
const target={endpoint,sourceId:source};
const draft={id:make(9).jobId,title:'[TEST] Reload',body:'Offline geschrieben',props:{Art:'Figur',SID:''}};
const queued=vm.runInContext('notionJob',context)(draft,target);
const restored=JSON.parse(JSON.stringify(queued));
assert.equal(restored.status,'notion-pending');assert.equal(restored.body,draft.body);assert.ok(!JSON.stringify(restored).includes(key));
assert.equal(vm.runInContext('targetMatches',context)(restored,{...target,sourceId:page}),false);
const submit=vm.runInContext('submitNotionJob',context);
await assert.rejects(submit(restored,key));const result=await submit(restored,key);
assert.equal(result.status,'notion-synced');assert.equal(result.remoteId,page);assert.equal(creates,10);
console.log('PASS: create-only, immutable outbox, real SQLite journal, repeat/concurrency, rejection, rate limit, ambiguous failures and lost browser receipt; no duplicate creates.');
