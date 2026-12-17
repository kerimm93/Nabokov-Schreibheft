import assert from 'node:assert/strict';
import worker from './worker.mjs';
const source='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const page='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const key='dummy-test-app-key-not-for-production-123456789';
const env={NOTION_TOKEN:'dummy-token',APP_ACCESS_KEY:key,NOTION_DATA_SOURCE_ID:source,ALLOWED_ORIGINS:'https://example.github.io'};
const origin='https://example.github.io';
const testRequester=(path,opts={})=>worker.fetch(new Request('https://worker.example'+path,{method:opts.method||'GET',headers:{Origin:opts.origin||origin,...(opts.auth===false?{}:{Authorization:'Bearer '+(opts.key||key)})}}),env);
let calls=[];
globalThis.fetch=async (url,options)=>{
 calls.push({url,method:options.method,body:options.body});
 assert.equal(options.headers.Authorization,'Bearer dummy-token');
 assert.equal(options.headers['Notion-Version'],'2026-12-01');
 const data={id:source,title:[{plain_text:'Test'}],properties:{
  Name:{type:'title',id:'title'},
  Art:{id:'select',type:'select',select:{options:[{name:'Figur',id:'1'}]}},
  SID:{type:'rich_text',id:'sid'},
  'Quelle & Herkunft':{type:'select',id:'origin',select:{options:[{name:'Analog',id:'2'}]}},
  'Entstanden am':{type:'date',id:'date'},
  Parent:{type:'relation',id:'parent'}
 }};
 if(url.endsWith('/data_sources/'+source)) return Response.json(data);
 const parsed=new URL(url);
 if(parsed.pathname==='/v1/data_sources/'+source+'/query'){
  const properties={
   Name:{type:'title',title:[{plain_text:'Beispiel'}]},
   Art:{type:'select',select:{name:'Figur'}},
   SID:{type:'rich_text',rich_text:[{plain_text:'01.a'}]},
   'Quelle & Herkunft':{type:'select',select:{name:'Analog'}},
   'Entstanden am':{type:'date',date:{start:'2026-11-30',end:null}},
   Parent:{type:'relation',relation:[{id:other}],has_more:false}
  };
  // Match Notion 2026-12-01: no explicit filters means only the title is returned.
  const filters=parsed.searchParams.getAll('filter_properties');
  const requested=filters.length?filters:['title'];
  const selected=Object.fromEntries(Object.entries(properties).filter(([name])=>requested.includes(name)||requested.includes(data.properties[name].id)));
  const cursor=JSON.parse(options.body).start_cursor;
  return Response.json({results:[{object:'page',id:page,created_time:'2026-12-01T10:00:00Z',last_edited_time:'2026-12-01T11:00:00Z',properties:selected}],has_more:!cursor,next_cursor:cursor?null:'next'});
 }
 if(url.endsWith('/pages/'+page))return Response.json({id:page,parent:{type:'data_source_id',data_source_id:source},last_edited_time:'2026-12-01T11:00:00Z'});
 if(url.endsWith('/pages/'+other))return Response.json({id:other,parent:{type:'data_source_id',data_source_id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc'}});
 if(url.endsWith('/pages/'+page+'/markdown?markdown_version=v2'))return Response.json({markdown:'Testtext',unknown_block_ids:[],truncated:false});
 throw new Error('Unexpected mocked API call '+url);
};
assert.equal((await testRequester('/schema',{origin:'https://attacker.example'})).status,403);
assert.equal((await testRequester('/schema',{auth:false})).status,401);
assert.equal((await testRequester('/schema',{key:'wrong'})).status,401);
assert.equal((await testRequester('/notes',{method:'POST'})).status,405);
assert.equal(calls.length,0);
const options=await testRequester('/notes',{method:'OPTIONS',auth:false});
assert.equal(options.status,204);assert.equal(options.headers.get('access-control-allow-origin'),origin);
let response=await testRequester('/schema');assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');const schema=await response.json();assert.equal(schema.properties.find(p=>p.name==='Art').options[0].name,'Figur');
response=await testRequester('/notes');assert.equal(response.status,200);
let list=await response.json();
assert.equal(list.notes[0].title,'Beispiel');
assert.equal(list.notes[0].props.SID,'01.a');
assert.equal(list.notes[0].props.Art,'Figur');
assert.equal(list.notes[0].props['Quelle & Herkunft'],'Analog');
assert.equal(list.notes[0].props['Entstanden am'].start,'2026-11-30');
assert.deepEqual(list.notes[0].props.Parent,{ids:[other],hasMore:false});
assert.equal(list.nextCursor,'next');
response=await testRequester('/notes?cursor=next');assert.equal(response.status,200);
list=await response.json();
assert.equal(list.notes[0].props.SID,'01.a');
assert.equal(list.notes[0].props['Quelle & Herkunft'],'Analog');
assert.equal(list.nextCursor,null);
assert.equal(JSON.parse(calls.at(-1).body).start_cursor,'next');
const queries=calls.filter(c=>new URL(c.url).pathname.endsWith('/query'));
assert.equal(queries.length,2);
for(const query of queries) assert.deepEqual(new Set(new URL(query.url).searchParams.getAll('filter_properties')),new Set(['Name','Art','SID','Quelle & Herkunft','Entstanden am','Parent']));
response=await testRequester('/notes/'+other+'/body');assert.equal(response.status,404);assert.ok(!calls.some(c=>c.url.includes(other+'/markdown')));
response=await testRequester('/notes/'+page+'/body');const body=await response.json();assert.equal(body.body,'Testtext');assert.equal(body.truncated,false);
assert.ok(calls.every(c=>c.method==='GET'||(c.method==='POST'&&new URL(c.url).pathname.endsWith('/query'))));
// Network failures must yield a useful but non-sensitive diagnostic only after authentication.
const originalFetch=globalThis.fetch;
globalThis.fetch=async()=>{throw new TypeError('Invalid header contains dummy-sensitive-value')};
let failure=await testRequester('/schema');
assert.equal(failure.status,502);
let failureText=await failure.text();
assert.ok(failureText.includes('SCHEMA / HEADER_INVALID'));
assert.ok(!failureText.includes('dummy-sensitive-value'));
globalThis.fetch=async(url,options)=>{
 if(new URL(url).pathname.endsWith('/query'))throw new TypeError('Network failure dummy-sensitive-value');
 return originalFetch(url,options);
};
failure=await testRequester('/notes');assert.equal(failure.status,502);
failureText=await failure.text();assert.ok(failureText.includes('NOTES_QUERY / FETCH_FAILED'));assert.ok(!failureText.includes('dummy-sensitive-value'));
globalThis.fetch=async()=>new Response('not json');
failure=await testRequester('/schema');assert.equal(failure.status,502);assert.ok((await failure.text()).includes('SCHEMA / INVALID_JSON'));
globalThis.fetch=originalFetch;
console.log('PASS: Origin, Schlüssel, Methoden, Schema, Pagination, dynamische Metadatenfilter und Fremdseiten-Schutz; Markdown-Lesezugriff; keine Notion-Schreiboperation.');
