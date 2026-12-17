/**
 * Nabokov v0.2: personal Notion proxy with create-only journal.
 * Required Cloudflare bindings:
 *   NOTION_TOKEN (secret), APP_ACCESS_KEY (secret, random >= 32 characters),
 *   NOTION_DATA_SOURCE_ID (text), ALLOWED_ORIGINS (comma-separated exact origins).
 * Optional SYNC_JOURNAL (D1); only new pages in the configured data source. No update/delete.
 */
const VERSION = '2026-12-01';
const uuid = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
const canonical = s => String(s || '').replace(/-/g, '').toLowerCase();
const text = a => (Array.isArray(a) ? a : []).map(x => x.plain_text ?? x.text?.content ?? '').join('');
const sameId = (a,b) => uuid.test(String(a || '')) && uuid.test(String(b || '')) && canonical(a) === canonical(b);

async function matchesSecret(supplied, expected) {
  if (typeof expected !== 'string' || expected.length < 32 || typeof supplied !== 'string' || supplied.length > 512) return false;
  const encoder = new TextEncoder();
  const a = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(supplied)));
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(expected)));
  let diff = 0;
  for (let i=0;i<a.length;i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
function json(out,status=200,origin=null,extra={}) {
  const headers = {
    'content-type':'application/json; charset=utf-8',
    'cache-control':'no-store',
    'x-content-type-options':'nosniff',
    'vary':'Origin',
    ...extra
  };
  if(origin) {
    headers['access-control-allow-origin']=origin;
    headers['access-control-allow-methods']='GET, POST, OPTIONS';
    headers['access-control-allow-headers']='Authorization, Content-Type';
    headers['access-control-expose-headers']='Retry-After';
  }
  return new Response(JSON.stringify(out),{status,headers});
}
class NotionError extends Error {
  constructor(status, retryAfter) { super('Notion API error'); this.status=status;this.retryAfter=retryAfter; }
}
class NotionTransportError extends Error {
  constructor(stage, reason) { super('Notion transport error');this.stage=stage;this.reason=reason; }
}
function transportReason(error) {
  // Only return fixed categories. Never expose raw exception messages or request details.
  const message=String(error?.message||'');
  if(/header|invalid character|invalid value/i.test(message)) return 'HEADER_INVALID';
  if(/cache.*(unsupported|not implemented|invalid)|unsupported.*cache|not implemented.*cache/i.test(message)) return 'CACHE_MODE';
  if(/redirect/i.test(message)) return 'REDIRECT';
  if(/timeout|timed out|abort/i.test(message)) return 'TIMEOUT';
  return 'FETCH_FAILED';
}
async function notion(env,path,body) {
  const stage=path==='/pages'&&body!==undefined?'PAGE_CREATE':path.includes('/query')?'NOTES_QUERY':path.includes('/markdown')?'PAGE_MARKDOWN':path.startsWith('/pages/')?'PAGE_LOOKUP':'SCHEMA';
  let response;
  try {
    response = await fetch('https://api.notion.com/v1'+path,{
    method:body===undefined?'GET':'POST',
    headers:{'Authorization':'Bearer '+env.NOTION_TOKEN,'Notion-Version':VERSION,'Content-Type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(body),
    redirect:'error',
    cache:'no-store'
  });
  } catch(error) {
    throw new NotionTransportError(stage,transportReason(error));
  }
  if(!response.ok) throw new NotionError(response.status,response.headers.get('Retry-After'));
  try {return await response.json();}
  catch {throw new NotionTransportError(stage,'INVALID_JSON');}
}
function schema(source) {
  return {
    id:source.id,
    name:text(source.title)||source.name||'Notion-Sammlung',
    properties:Object.entries(source.properties || {}).map(([name,p])=>({
      name,id:p.id,type:p.type,
      options:['select','multi_select','status'].includes(p.type)?(p[p.type]?.options || []).map(x=>({id:x.id,name:x.name})):undefined
    }))
  };
}
function value(p) {
  switch(p.type) {
    case 'title': case 'rich_text': return text(p[p.type]);
    case 'select': case 'status': return p[p.type]?.name ?? null;
    case 'multi_select':return (p.multi_select||[]).map(x=>x.name);
    case 'relation':return {ids:(p.relation||[]).map(x=>x.id),hasMore:!!p.has_more};
    case 'date':return p.date?{start:p.date.start,end:p.date.end??null,timezone:p.date.time_zone??null}:null;
    case 'number':case 'checkbox':case 'url':case 'email':case 'phone_number':
    case 'created_time':case 'last_edited_time':return p[p.type]??null;
    default:return null; // read-only pilot: unsupported properties are not modified.
  }
}
function note(p) {
  const entries = Object.entries(p.properties || {});
  const titleEntry = entries.find(([,v])=>v.type==='title');
  return {
    id:p.id,title:titleEntry?text(titleEntry[1].title):'',
    editedAt:p.last_edited_time,createdAt:p.created_time,
    props:Object.fromEntries(entries.map(([name,v])=>[name,value(v)]))
  };
}

class InputError extends Error {}
function richText(s){
  const chunks=[];let chunk='';
  for(const char of s){if(chunk.length+char.length>1900){chunks.push({type:'text',text:{content:chunk}});chunk='';}chunk+=char;}
  if(chunk)chunks.push({type:'text',text:{content:chunk}});
  return chunks;
}
async function readCreateInput(request,sourceId){
  const raw=await request.text();
  if(raw.length>150000)throw new InputError('Auftrag zu groß.');
  let x;try{x=JSON.parse(raw)}catch{throw new InputError('Ungültiger Auftrag.')}
  if(!x||!uuid.test(x.jobId||'')||!sameId(x.sourceId,sourceId)||typeof x.title!=='string'||!x.title.trim()||x.title.length>2000||typeof x.body!=='string'||x.body.length>30000||!x.props||typeof x.props!=='object'||Array.isArray(x.props)||Object.keys(x.props).length>30)throw new InputError('Ungültige Auftragsdaten oder andere Sammlung.');
  const props=Object.fromEntries(Object.entries(x.props).sort(([a],[b])=>a<b?-1:a>b?1:0));
  for(const [name,v] of Object.entries(props))if(name.length>200||['__proto__','prototype','constructor'].includes(name)||typeof v!=='string'||v.length>2000)throw new InputError('Ungültige Metadaten.');
  const bytes=new TextEncoder().encode(JSON.stringify([canonical(sourceId),x.title,x.body,props]));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  return {id:canonical(x.jobId),source:canonical(sourceId),title:x.title,body:x.body,props,hash};
}
function createPayload(input,source){
  const fields=source.properties||{};
  const title=Object.entries(fields).find(([,p])=>p.type==='title')?.[1];
  if(!title?.id)throw new InputError('Titelfeld fehlt.');
  const values=Object.create(null);values[title.id]={title:richText(input.title)};
  for(const [name,v] of Object.entries(input.props)){
    if(v==='')continue;
    const field=Object.hasOwn(fields,name)?fields[name]:null;
    if(!field||!field.id||field.type==='title')throw new InputError('Metadaten passen nicht zur Sammlung.');
    if(field.type==='rich_text')values[field.id]={rich_text:richText(v)};
    else if(field.type==='select'||field.type==='status'){
      const option=field[field.type]?.options?.find(o=>o.name===v);
      if(!option?.id)throw new InputError('Auswahlwert existiert nicht im Notion-Schema.');
      values[field.id]={[field.type]:{id:option.id}};
    }else if(field.type==='date'){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw new InputError('Ungültiges Datum.');
      values[field.id]={date:{start:v}};
    }else if(field.type==='number'){
      if(!v.trim()||!Number.isFinite(Number(v)))throw new InputError('Ungültige Zahl.');
      values[field.id]={number:Number(v)};
    }else throw new InputError('Metadaten-Typ für neue Zettel noch nicht unterstützt.');
  }
  // Plain prose, not interpreted as Markdown or embedded HTML. Preserve newlines.
  const children=input.body?[{object:'block',type:'paragraph',paragraph:{rich_text:richText(input.body)}}]:[];
  return {parent:{type:'data_source_id',data_source_id:source.id},properties:values,children,notifications:{mode:'silent'}};
}
function receipt(row,input,cors){
  if(row.payload_hash!==input.hash)return json({error:'Auftrag wurde nach dem Ablegen geändert.',jobState:'conflict'},409,cors);
  if(row.state==='complete')return json({jobState:'complete',jobId:input.id,sourceId:input.source,pageId:row.page_id},200,cors);
  if(row.state==='rejected')return json({error:'Notion hat den Auftrag abgelehnt. Lokale Kopie bleibt erhalten.',jobState:'rejected'},409,cors);
  if(row.state==='submitting'||row.state==='uncertain')return json({error:'Erstellung nicht eindeutig bestätigt. Keine erneute Erstellung; Status später prüfen.',jobState:'uncertain'},409,cors);
  return null; // Only a definitive rejection (e.g. 429) can be retried.
}
async function createNote(request,env,sourceId,cors){
  let input;
  try{input=await readCreateInput(request,sourceId)}catch(e){if(e instanceof InputError)return json({error:e.message,jobState:'not_submitted'},400,cors);throw e;}
  const db=env.SYNC_JOURNAL;
  const lookup=()=>db.prepare('SELECT payload_hash,state,page_id FROM sync_jobs WHERE source_id=? AND job_id=?').bind(input.source,input.id).first();
  let row=await lookup();
  if(row){const done=receipt(row,input,cors);if(done)return done;}
  let payload;
  try{
    const source=await notion(env,'/data_sources/'+sourceId);
    if(!sameId(source.id,sourceId))throw new InputError('Sammlung stimmt nicht überein.');
    payload=createPayload(input,source);
  }catch(e){if(e instanceof InputError)return json({error:e.message,jobState:'not_submitted'},400,cors);throw e;}
  // Reserve atomically on D1 before making the only possible create request.
  const reservation=row
    ?await db.prepare("UPDATE sync_jobs SET state='submitting',updated_at=CURRENT_TIMESTAMP WHERE source_id=? AND job_id=? AND payload_hash=? AND state='retryable'").bind(input.source,input.id,input.hash).run()
    :await db.prepare("INSERT OR IGNORE INTO sync_jobs (source_id,job_id,payload_hash,state) VALUES (?,?,?,'submitting')").bind(input.source,input.id,input.hash).run();
  if(reservation.meta.changes!==1){
    row=await lookup();
    return row?(receipt(row,input,cors)||json({error:'Auftrag erneut prüfen.',jobState:'retryable'},409,cors)):json({error:'Journal nicht verfügbar.',jobState:'retryable'},503,cors);
  }
  const state=(value,pageId=null)=>db.prepare("UPDATE sync_jobs SET state=?,page_id=?,updated_at=CURRENT_TIMESTAMP WHERE source_id=? AND job_id=? AND state='submitting'").bind(value,pageId,input.source,input.id).run();
  try{
    const page=await notion(env,'/pages',payload);
    if(!uuid.test(page.id||''))throw new Error('Unbekannte Create-Antwort');
    const saved=await state('complete',page.id);
    if(saved.meta.changes!==1)throw new Error('Quittung nicht gespeichert');
    return json({jobState:'complete',jobId:input.id,sourceId:input.source,pageId:page.id},200,cors);
  }catch(e){
    // These explicit Notion responses mean the request was rejected, not a lost response.
    const rejected=e instanceof NotionError&&[400,401,403,404,429].includes(e.status);
    const next=rejected?(e.status===400?'rejected':'retryable'):'uncertain';
    try{await state(next)}catch{return json({error:'Auftragsstatus unklar. Keine erneute Erstellung.',jobState:'uncertain'},503,cors);}
    if(next==='retryable')return json({error:e.status===429?'Notion-Anfragelimit erreicht.':'Notion-Schreibzugriff prüfen.',jobState:'retryable',retryAfter:e.status===429?Math.min(3600,Math.max(1,Number(e.retryAfter)||60)):null},e.status===429?429:403,cors);
    if(next==='rejected')return json({error:'Notion hat die neuen Zetteldaten abgelehnt.',jobState:'rejected'},400,cors);
    return json({error:'Erstellung nicht eindeutig bestätigt. Keine erneute Erstellung.',jobState:'uncertain'},409,cors);
  }
}

export default {
  async fetch(request,env) {
    const origin=request.headers.get('Origin');
    const allowed=(env.ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean);
    const cors=origin && allowed.includes(origin) && origin!=='null'?origin:null;
    if(origin&&!cors) return json({error:'Origin nicht freigegeben.'},403);
    if(request.method==='OPTIONS') {
      if(!cors) return json({error:'Origin nicht freigegeben.'},403);
      return new Response(null,{status:204,headers:{
        'access-control-allow-origin':cors,'access-control-allow-methods':'GET, POST, OPTIONS',
        'access-control-allow-headers':'Authorization, Content-Type','access-control-max-age':'600','vary':'Origin'
      }});
    }
    const path=new URL(request.url);
    const creating=request.method==='POST'&&path.pathname==='/notes'&&!path.search&&!!env.SYNC_JOURNAL;
    if(request.method!=='GET'&&!creating) return json({error:'Methode nicht freigegeben.'},405,cors,{'allow':'GET, OPTIONS'});
    if(!env.NOTION_TOKEN||!uuid.test(env.NOTION_DATA_SOURCE_ID||'')||!env.APP_ACCESS_KEY||env.APP_ACCESS_KEY.length<32||!allowed.length) {
      return json({error:'Worker noch nicht vollständig eingerichtet.'},503,cors);
    }
    const match=request.headers.get('Authorization')?.match(/^Bearer (.+)$/);
    if(!await matchesSecret(match?.[1],env.APP_ACCESS_KEY)) return json({error:'Ungültiger App-Zugangsschlüssel.'},401,cors);
    const sourceId=env.NOTION_DATA_SOURCE_ID;
    try {
      if(creating)return await createNote(request,env,sourceId,cors);
      if(path.pathname==='/schema') {
        return json(schema(await notion(env,'/data_sources/'+sourceId)),200,cors);
      }
      if(path.pathname==='/notes') {
        const cursor=path.searchParams.get('cursor');
        if(cursor&&cursor.length>512) return json({error:'Ungültiger Cursor.'},400,cors);
        // API 2026-12-01 returns title-only pages unless properties are explicitly requested.
        // Discover the names from the configured collection, not from a fixed writing profile.
        const source=await notion(env,'/data_sources/'+sourceId);
        const params=new URLSearchParams();
        const readableTypes=new Set(['title','rich_text','select','status','multi_select','relation','date','number','checkbox','url','email','phone_number','created_time','last_edited_time']);
        for(const [name,property] of Object.entries(source.properties || {})) {
          if(readableTypes.has(property.type)) params.append('filter_properties',name);
        }
        const data=await notion(env,'/data_sources/'+sourceId+'/query?'+params.toString(),{
          result_type:'page',page_size:100,...(cursor?{start_cursor:cursor}:{})
        });
        return json({
          dataSourceId:sourceId,
          notes:(data.results||[]).filter(p=>p.object==='page'&&!p.in_trash&&!p.archived&&!p.is_archived).map(note),
          nextCursor:data.has_more?data.next_cursor:null
        },200,cors);
      }
      const m=path.pathname.match(/^\/notes\/([^/]+)\/body$/);
      if(m&&uuid.test(m[1])) {
        const id=m[1];
        // Never allow a client to read an arbitrary page from token's broader workspace permissions.
        const page=await notion(env,'/pages/'+id);
        if(page.in_trash||page.archived||page.is_archived||page.parent?.type!=='data_source_id'||!sameId(page.parent.data_source_id,sourceId)) {
          return json({error:'Zettel gehört nicht zur freigegebenen Sammlung.'},404,cors);
        }
        const content=await notion(env,'/pages/'+id+'/markdown?markdown_version=v2');
        return json({id:page.id,editedAt:page.last_edited_time,body:content.markdown??'',truncated:!!content.truncated||!!content.unknown_block_ids?.length,warnings:(content.warnings||[]).length},200,cors);
      }
      return json({error:'Endpunkt nicht gefunden.'},404,cors);
    } catch(e) {
      // Never return upstream request bodies, tokens, or arbitrary error text.
      if(e instanceof NotionError) {
        const status=e.status===429?429:e.status===404?404:e.status===401||e.status===403?502:503;
        const messages={429:'Notion-Anfragelimit erreicht. Bitte später erneut versuchen.',404:'Notion-Ressource nicht gefunden oder nicht freigegeben.',502:'Notion-Zugriff verweigert; Integration und Freigabe prüfen.',503:'Notion konnte die Anfrage nicht verarbeiten.'};
        return json({error:messages[status],upstreamStatus:e.status},status,cors,e.retryAfter?{'retry-after':e.retryAfter}:{});
      }
      if(e instanceof NotionTransportError) {
        return json({error:'Notion-Abruf fehlgeschlagen ('+e.stage+' / '+e.reason+').',stage:e.stage,reason:e.reason},502,cors);
      }
      return json({error:'Notion-Antwort konnte nicht verarbeitet werden (PROCESSING_FAILED).',reason:'PROCESSING_FAILED'},502,cors);
    }
  }
};
