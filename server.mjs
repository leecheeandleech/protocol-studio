import http from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { performance } from 'node:perf_hooks'
import { compile, ProtocolError, migrateProject } from './src/language.mjs'
import { diagnostic } from './src/i18n.mjs'
import { Engine, applyCommand, publicState, visibleInformation } from './src/engine.mjs'
import { readProject, mapHTML, fullMapSVG, reportHTML, zip, projectEntries, runEntries } from './src/export.mjs'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const sha = x => createHash('sha256').update(x).digest('hex')
const secret = () => randomBytes(24).toString('base64url')
export function startServer(options = {}) {
  const dataDir = options.dataDir || process.env.PROTOCOL_DATA || path.join(ROOT,'data')
  if (options.dbPath !== ':memory:') mkdirSync(dataDir,{recursive:true})
  const db = new DatabaseSync(options.dbPath || path.join(dataDir,'protocol.sqlite'))
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;')
  db.exec(`CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, revision INTEGER, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS events(run_id TEXT, seq INTEGER, json TEXT NOT NULL, PRIMARY KEY(run_id,seq));
    CREATE TABLE IF NOT EXISTS requests(run_id TEXT, id TEXT, digest TEXT, revision INTEGER, PRIMARY KEY(run_id,id));
    CREATE TABLE IF NOT EXISTS invitations(digest TEXT PRIMARY KEY, run_id TEXT, name TEXT, roles TEXT);
    CREATE TABLE IF NOT EXISTS sessions(digest TEXT PRIMARY KEY, json TEXT, expires INTEGER);
    CREATE TABLE IF NOT EXISTS project_source_backups(id TEXT, revision INTEGER, json TEXT, migrated_at INTEGER, PRIMARY KEY(id,revision));`)
  if(!db.prepare("PRAGMA table_info(invitations)").all().some(c=>c.name==='access'))
    db.exec("ALTER TABLE invitations ADD COLUMN access TEXT")
  let hostKey = options.hostKey
  if (!hostKey) {
    const keyFile = path.join(dataDir,'host-key.txt')
    hostKey = existsSync(keyFile) ? readFileSync(keyFile,'utf8').trim() : secret()
    if (!existsSync(keyFile)) writeFileSync(keyFile,hostKey+'\n',{mode:0o600})
  }
  const demo = readProject(path.join(ROOT,'examples/collaborative'))
  if (!db.prepare('SELECT id FROM projects WHERE id=?').get('demo')) db.prepare('INSERT INTO projects VALUES(?,?,?)').run('demo',1,JSON.stringify({project:demo,program:compile(demo)}))
  // Only editable project sources migrate. Executed Run snapshots and their events remain exact.
  for (const row of db.prepare('SELECT * FROM projects').all()) {
    const original=JSON.parse(row.json), migration=migrateProject(original.project)
    if (!migration.changed.length) continue
    const program=compile(migration.project)
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare('INSERT OR IGNORE INTO project_source_backups VALUES(?,?,?,?)').run(row.id,row.revision,row.json,Date.now())
      db.prepare('UPDATE projects SET revision=?,json=? WHERE id=?').run(row.revision+1,JSON.stringify({...original,project:migration.project,program,migration:{separator:'comma',files:migration.changed}}),row.id)
      db.exec('COMMIT')
    } catch(error) { db.exec('ROLLBACK');throw error }
  }
  const clients = new Map(), wallOrigin = Date.now(), monoOrigin = performance.now()
  const now = () => wallOrigin + Math.floor(performance.now()-monoOrigin)
  const loadRun = id => { const row = db.prepare('SELECT json FROM runs WHERE id=?').get(id); if (!row) throw new ProtocolError('Run not found'); return JSON.parse(row.json) }
  const projectRow = id => { const row = db.prepare('SELECT * FROM projects WHERE id=?').get(id); if (!row) throw new ProtocolError('Project not found'); return {id,revision:row.revision,...JSON.parse(row.json)} }
  function notify(state) { for (const res of clients.get(state.id) || []) res.write(`id: ${state.revision}\nevent: change\ndata: ${JSON.stringify({revision:state.revision})}\n\n`) }
  function persist(state,previousEvents = 0,request = null) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare('INSERT OR REPLACE INTO runs VALUES(?,?)').run(state.id,JSON.stringify(state))
      const insert = db.prepare('INSERT INTO events VALUES(?,?,?)')
      for (const event of state.history.slice(previousEvents)) insert.run(state.id,event.seq,JSON.stringify(event))
      if (request) db.prepare('INSERT INTO requests VALUES(?,?,?,?)').run(state.id,request.id,request.digest,state.revision)
      db.exec('COMMIT')
    } catch (e) { db.exec('ROLLBACK'); throw e }
    notify(state)
  }
  function session(req) {
    const token = /(?:^|;\s*)protocol_session=([^;]+)/.exec(req.headers.cookie || '')?.[1]
    if (!token) return null
    const row = db.prepare('SELECT json,expires FROM sessions WHERE digest=?').get(sha(token))
    return row && row.expires > now() ? JSON.parse(row.json) : null
  }
  function requireHost(s) { if (!s?.admin) throw Object.assign(new Error('Host login required'),{status:403}) }
  function requireRun(s,id) { if (!s || (!s.admin && s.run_id !== id)) throw Object.assign(new Error('Join this run with an invitation code'),{status:403}) }
  function json(res,status,value,extra = {}) { if(value?.error)value={...value,error:diagnostic(value.error,res.locale||'en')};res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...extra}); res.end(JSON.stringify(value)) }
  function output(res,value,mime,filename = null) {
    res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-store',...(filename ? {'Content-Disposition':`attachment; filename="${filename}"`} : {})});res.end(value)
  }
  function issueSession(res,actor) {
    const token=secret(); db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token),JSON.stringify(actor),now()+7*86400000)
    json(res,200,{actor},{'Set-Cookie':`protocol_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800`})
  }
  async function body(req) {
    const chunks=[];let length=0
    for await (const chunk of req) { length+=chunk.length;if(length>32_000_000)throw Object.assign(new Error('Request exceeds 32 MB'),{status:413});chunks.push(chunk) }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') } catch { throw new ProtocolError('Request body must be JSON') }
  }
  const server = http.createServer(async (req,res)=> {
    try {
      const url = new URL(req.url,'http://localhost'), parts=url.pathname.split('/').filter(Boolean)
      const locale=url.searchParams.get('lang')||req.headers['accept-language']||'zh';res.locale=String(locale).startsWith('en')?'en':'zh'
      if (!['GET','HEAD'].includes(req.method)) {
        const origin=req.headers.origin
        if (origin && new URL(origin).host !== req.headers.host) return json(res,403,{error:'Cross-origin mutation rejected'})
      }
      res.setHeader('X-Content-Type-Options','nosniff')
      res.setHeader('Referrer-Policy','same-origin')
      res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'self'")
      if (req.method === 'GET' && url.pathname === '/api/health') return json(res,200,{ok:true,version:'3.0.1'})
      if (req.method === 'POST' && url.pathname === '/api/login') {
        const b=await body(req)
        if(typeof b.key==='string' && b.key.length===hostKey.length && timingSafeEqual(Buffer.from(b.key),Buffer.from(hostKey)))return issueSession(res,{id:'host',name:'Host',roles:[],admin:true})
        const invite=typeof b.key==='string' && db.prepare('SELECT * FROM invitations WHERE digest=?').get(sha(b.key))
        if(!invite)return json(res,403,{error:'Invalid host key or invitation code'})
        return issueSession(res,{id:invite.digest,name:invite.name,roles:JSON.parse(invite.roles),...JSON.parse(invite.access||"{}"),run_id:invite.run_id,admin:false})
      }
      if(req.method==='POST' && url.pathname==='/api/logout')return json(res,200,{ok:true},{'Set-Cookie':'protocol_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'})
      const actor=session(req)
      if(req.method==='GET' && url.pathname==='/api/bootstrap') {
        if(!actor)return json(res,200,{actor:null,projects:[],runs:[]})
        const projects=actor.admin ? db.prepare('SELECT id,revision,json FROM projects').all().map(r=>({id:r.id,revision:r.revision,title:JSON.parse(r.json).program.title})) : []
        const runs=db.prepare('SELECT json FROM runs').all().map(r=>JSON.parse(r.json)).filter(r=>actor.admin || r.id===actor.run_id).map(r=>({id:r.id,title:r.title,status:r.status,revision:r.revision,created_at:r.created_at}))
        return json(res,200,{actor,projects,runs})
      }
      if(parts[0]==='api' && parts[1]==='projects') {
        requireHost(actor)
        if(req.method==='POST' && parts.length===2) {
          const b=await body(req),migration=migrateProject(b.project),program=compile(migration.project),id=secret().slice(0,12)
          db.prepare('INSERT INTO projects VALUES(?,?,?)').run(id,1,JSON.stringify({project:migration.project,program}));return json(res,201,{id,revision:1,program,migrated:migration.changed})
        }
        const id=parts[2], row=projectRow(id)
        if(req.method==='GET' && parts.length===3)return json(res,200,row)
        if(req.method==='PUT' && parts.length===3) {
          const b=await body(req)
          if(b.expected_revision!==row.revision)return json(res,409,{error:'Project revision changed; reload before saving'})
          const program=compile(b.project), revision=row.revision+1
          db.prepare('UPDATE projects SET revision=?,json=? WHERE id=?').run(revision,JSON.stringify({project:b.project,program}),id)
          return json(res,200,{id,revision,program})
        }
        if(req.method==='GET' && parts[3]==='map')return output(res,mapHTML(row.program,res.locale),'text/html; charset=utf-8')
        if(req.method==='GET' && parts[3]==='map.svg')return output(res,fullMapSVG(row.program,res.locale),'image/svg+xml; charset=utf-8','node-map.svg')
        if(req.method==='GET' && parts[3]==='export')return output(res,zip(projectEntries(row.project)),'application/zip','protocol-project.zip')
      }
      if(parts[0]==='api' && parts[1]==='validate' && req.method==='POST') { requireHost(actor);const b=await body(req);return json(res,200,{program:compile(b.project)}) }
      if(parts[0]==='api' && parts[1]==='runs') {
        if(req.method==='POST' && parts.length===2) {
          requireHost(actor);const b=await body(req), p=projectRow(b.project_id), state=Engine.create(p.program,p.project,{title:b.title,metadata:b.metadata},now())
          persist(state);return json(res,201,{id:state.id,state:publicState(state)})
        }
        const id=parts[2];requireRun(actor,id)
        const state=loadRun(id)
        if(req.method==='GET' && parts.length===3)return json(res,200,{state:publicState(state),actor,server_now:now()})
        if(req.method==='POST' && parts[3]==='invitations') {
          requireHost(actor);const b=await body(req),code=secret().slice(0,18)
          const permissions=b.permissions??[],readonly=b.readonly===true
          if(!Array.isArray(permissions)||permissions.some(x=>!['record','correct','withdraw'].includes(x))||readonly&&(permissions.length||b.roles?.length))throw new ProtocolError('Invalid permissions')
          if(!b.name?.trim() || !Array.isArray(b.roles) || (!readonly&&!permissions.length&&!b.roles.length) || b.roles.some(r=>state.program.definitions[r]?.kind!=='role'))throw new ProtocolError('Participant name and valid roles are required')
          db.prepare('INSERT INTO invitations VALUES(?,?,?,?,?)').run(sha(code),id,b.name.trim(),JSON.stringify(b.roles),JSON.stringify({readonly,permissions}))
          return json(res,201,{code,name:b.name.trim(),roles:b.roles})
        }
        if(req.method==='GET' && parts[3]==='information')return json(res,200,{information:visibleInformation(state,url.searchParams.get('task_id'))})
        if(req.method==='POST' && parts[3]==='preview') {
          const b=await body(req)
          const next=applyCommand(state,{...b,type:'withdraw',reason:'preview'},actor,now())
          const impact=next.history.findLast(e=>e.type==='node.withdrawn').payload
          return json(res,200,{impact,revision:state.revision})
        }
        if(req.method==='POST' && parts[3]==='commands') {
          const b=await body(req)
          if(typeof b.request_id!=='string' || b.request_id.length>150 || !b.command || b.command.type==='tick')throw new ProtocolError('A request_id and a human command are required')
          const digest=sha(JSON.stringify({command:b.command,actor})), prev=db.prepare('SELECT * FROM requests WHERE run_id=? AND id=?').get(id,b.request_id)
          if(prev) {
            if(prev.digest!==digest)return json(res,409,{error:'request_id was already used for another command'})
            return json(res,200,{revision:prev.revision,duplicate:true})
          }
          const next=applyCommand(state,b.command,actor,now());persist(next,state.history.length,{id:b.request_id,digest})
          return json(res,200,{revision:next.revision})
        }
        if(req.method==='GET' && parts[3]==='stream') {
          res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'})
          res.write(`event: change\ndata: ${JSON.stringify({revision:state.revision})}\n\n`)
          if(!clients.has(id))clients.set(id,new Set());clients.get(id).add(res)
          const heartbeat=setInterval(()=>res.write(': heartbeat\n\n'),15000)
          res.on('close',()=>{clearInterval(heartbeat);clients.get(id)?.delete(res)})
          return
        }
        if(req.method==='GET' && parts[3]==='assets') { const a=state.project.assets?.[url.searchParams.get('path')];if(!a)return json(res,404,{error:'Asset not found'});return output(res,Buffer.from(a.base64,'base64'),'application/octet-stream','project-resource.bin') }
        if(req.method==='GET' && parts[3]==='map')return output(res,mapHTML(state.program,res.locale),'text/html; charset=utf-8')
        if(req.method==='GET' && parts[3]==='report')return output(res,reportHTML(state,res.locale),'text/html; charset=utf-8')
        if(req.method==='GET' && parts[3]==='export')return output(res,zip(runEntries(state,res.locale)),'application/zip','protocol-run-'+id+'.zip')
        if(req.method==='GET' && parts[3]==='attachments') {
          const a=state.attachments?.[parts[4]];if(!a)return json(res,404,{error:'Attachment not found'})
          return output(res,Buffer.from(a.base64,'base64'),'application/octet-stream','attachment.bin')
        }
      }
      if(req.method==='GET' && !url.pathname.startsWith('/api/')) {
        const files={'/':'index.html','/index.html':'index.html','/favicon.svg':'favicon.svg','/app.js':'app.js','/style.css':'style.css','/identity.css':'identity.css','/icons.js':'icons.js','/language.js':'../src/language.mjs','/graph.js':'graph.js','/designer.js':'designer.js','/designer-model.js':'designer-model.js','/designer.css':'designer.css','/runtime.js':'runtime.js','/review.js':'review.js','/console.css':'console.css','/i18n.js':'../src/i18n.mjs','/runtime-view.js':'../src/runtime-view.mjs','/time.js':'../src/time.mjs'}
        const name=files[url.pathname]
        if(name) {
          let value=readFileSync(path.join(ROOT,'public',name),'utf8')
          if(url.pathname==='/language.js')value=value.replace("import posix from 'node:path/posix'","const posix = { dirname: p => p.includes('/') ? p.slice(0,p.lastIndexOf('/')) : '.', join: (...p) => { const r=[]; for(const s of p.join('/').split('/')) { if(s==='..') r.pop(); else if(s && s!=='.')r.push(s) }; return r.join('/') } }")
          return output(res,value,name.endsWith('.svg')?'image/svg+xml; charset=utf-8':name.endsWith('.css')?'text/css; charset=utf-8':name.endsWith('.js')||name.endsWith('.mjs')?'text/javascript; charset=utf-8':'text/html; charset=utf-8')
        }
      }
      json(res,404,{error:'Not found'})
    } catch(e) { if(!res.headersSent)json(res,e.status || (e instanceof ProtocolError ? 409 : 500),{error:e.message});else res.end() }
  })
  const timer=setInterval(()=> {
    for(const row of db.prepare('SELECT json FROM runs').all()) {
      const state=JSON.parse(row.json);if(state.control_status!=='running')continue
      try { const next=applyCommand(state,{type:'tick'},{name:'Runtime',roles:[],admin:true},now());if(next.history.length>state.history.length+1)persist(next,state.history.length) } catch(e) { if(!options.quiet)console.error('Timer:',e.message) }
    }
  },500)
  timer.unref()
  server.on('close',()=>{clearInterval(timer);db.close()})
  const close=()=>{for(const set of clients.values())for(const res of set)res.end();return new Promise(resolve=>server.close(resolve))}
  server.listen(options.port ?? Number(process.env.PORT || 4310),options.host || process.env.HOST || '0.0.0.0',()=> {
    if(process.send)process.send('ready')
    if(options.quiet)return
    const port=server.address().port
    console.log(`\nProtocol Studio v3.0.1\nLocal: http://localhost:${port}\nHost key: ${hostKey}\nDatabase: ${options.dbPath || path.join(dataDir,'protocol.sqlite')}`)
    for(const list of Object.values(networkInterfaces()))for(const a of list || [])if(a.family==='IPv4' && !a.internal)console.log(`LAN: http://${a.address}:${port}`)
    console.log('Participants use invitations created by the host. Ctrl+C stops the server.\n')
  })
  return {server,db,hostKey,close}
}
if(process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href) {
  const app=startServer();let stopping=false;const shutdown=()=>{if(stopping)return;stopping=true;app.close().then(()=>process.exit(0))};process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);process.on('message',message=>{if(message==='shutdown')shutdown()})
}
