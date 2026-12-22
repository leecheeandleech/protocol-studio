// Self-contained vector trees for the print preview and offline exports.
// Geometry uses CSS pixels at 186 mm. Break long trees between leaves,
// carrying the root and the current branch onto the next sheet.
import { codeLabel } from './i18n.mjs'
import { resolveCondition } from './language.mjs'

const xml=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const title=(p,k)=>p.definitions[k]?.title||k
const colors={
  step:['#3848a8','#f1f3ff'], parallel:['#0a7066','#e9f7f4'],
  join:['#12628a','#edf7fc'], loop:['#955314','#fff5e5'],
  route:['#773e95','#f8effc']
}
function wrap(text,width,size){
  const lines=[]
  let line='', used=0
  for(const ch of String(text||'')){
    const w=size*(/[\u0020-\u007e]/.test(ch)?(/[MW@%]/.test(ch)?1:/[A-Z0-9]/.test(ch)?.73:.59):1.04)
    if(used+w>width*1.12||ch==='\n'){lines.push(line);line='';used=0}
    if(ch!=='\n'){line+=ch;used+=w}
  }
  if(line)lines.push(line)
  return lines
}
function box(label,detail,width){
  const rows=[...wrap(label,width-25,14).map(text=>({text,size:14})),
    ...wrap(detail,width-25,12).map(text=>({text,size:12}))]
  return {rows,width,h:Math.max(32,rows.length*16+10)}
}
function drawBox(b,x,y,ink,paper,root=false){
  // Constrain exceptionally wide font substitutions only where needed.
  return `<rect x="${x}" y="${y-b.h/2}" width="${b.width}" height="${b.h}" rx="8" fill="${paper}" stroke="${ink}" stroke-opacity=".45"/>`+
    b.rows.map(({text,size},i)=>`<text x="${x+12}" y="${y-(b.rows.length-1)*8+i*16+5}" font-size="${size}" font-weight="${size===14?650:400}" fill="${root?'#ffffff':size===14?ink:'#495569'}" data-fit="${b.width-24}">${xml(text)}</text>`).join('')
}
function curve(x,y,to,end,color){
 const mid=(x+to)/2
 return `<path d="M${x} ${y} C${mid} ${y} ${mid} ${end} ${to} ${end}" fill="none" stroke="${color}" stroke-width="1.8"/><circle cx="${to}" cy="${end}" r="3" fill="${color}"/>`
}
function diagrams(root,groups){
 const pages=[], head=box(root,'',145)
 let parts=[],height=0
 function flush(){
   if(!parts.length)return
   const h=Math.max(head.h,height)+18,mid=h/2
   let paths='',labels='',top=(h-height)/2
   for(const part of parts){
     const y=top+part.h/2,[ink,pale]=colors[part.kind]
     paths+=curve(146,mid,184,y,ink)
     labels+=drawBox(part.branch,184,y,ink,pale)
     let y0=top+(part.h-part.rowsHeight)/2
     for(const leaf of part.leaves){
       const cy=y0+leaf.b.h/2
       paths+=curve(362,y,401,cy,ink)
       const content=drawBox(leaf.b,401,cy,'#1e2b42','#ffffff')
       labels+=leaf.href?`<a href="#${xml(leaf.href)}">${content}</a>`:content
       y0+=leaf.b.h+7
     }
     top+=part.h+7
   }
   pages.push({h,content:paths+drawBox(head,1,mid,'#243354','#243354',true)+labels})
   parts=[];height=0
 }
 for(const g of groups){
   if(!g.items.length)continue
   const branch=box(g.name,g.note,178)
   let part
   for(const item of g.items){
     const b=box(item.label,item.note,297)
     const rh=part?part.rowsHeight+7+b.h:b.h
     const extra=part?Math.max(branch.h,rh)-part.h:(height?7:0)+Math.max(branch.h,rh)
     if(height+extra>715){flush();part=null}
     if(!part){
       part={branch,kind:g.kind,h:0,rowsHeight:0,leaves:[]}
       if(parts.length)height+=7
       parts.push(part)
     }
     height-=part.h
     part.rowsHeight+=b.h+(part.leaves.length?7:0)
     part.h=Math.max(branch.h,part.rowsHeight)
     height+=part.h
     part.leaves.push({b,href:item.href})
   }
 }
 flush()
 return pages.map(({h,content},i)=>`<div class="print-block mindmap">${pages.length>1?`<div class="map-count">${xml(root)} · ${i+1} / ${pages.length}</div>`:''}<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${xml(root)}" viewBox="0 0 700 ${h}" width="700" height="${h}"><title>${xml(root)}</title>${content}</svg></div>`)
}

export function definitionTrees(p,l,id=null){
 const def=id?p.definitions[id]:p.main, groups=[], word=(zh,en)=>l==='en'?en:zh
 const root=id?title(p,id):word('主流程','Main workflow')
 const sequence=word('顺序执行','Sequence'),label=k=>codeLabel(k,l)
 let last
 function leaf(group,item){
   if(last!==group){groups.push({...group,items:[]});last=group}
   groups.at(-1).items.push(item)
 }
 function visit(f,path,g,stack=[]){
   if(f.use){
     const d=p.definitions[f.use]
     if(d.kind==='structure'&&!stack.includes(f.use)){
       visit(d.body,path,{kind:g.kind,name:title(p,f.use),note:[g.note,g.name].filter(Boolean).join(' · ')},[...stack,f.use]);return
     }
     const note=d.kind==='node'?[label(d.type),title(p,d.role)]:[f.as]
     leaf(g,{label:path+'  '+title(p,f.use),note:note.filter(Boolean).join(' · '),href:d.kind==='module'?f.use:null})
   }else if(f.sequence)f.sequence.forEach((child,i)=>visit(child,path?path+'.'+(i+1):String(i+1),g,stack))
   else if(f.branch)Object.entries(f.branch).forEach(([lane,child],i)=>{
     visit(child,path+'.'+(i+1),{name:lane,kind:'parallel',note:[label('branch'),f.as,g.kind!=='step'?g.name:''].filter(Boolean).join(' · ')},stack)
   })
   else if(f.converge)leaf({kind:'join',name:path+'  '+label('converge'),note:label(f.accept||'completed')},{label:f.converge.join(' + ')})
   else if(f.iterate||f.scope){
     const kind=f.iterate?'iterate':'scope',child=f[kind]
     visit(child.body,path+'.1',{kind:'loop',name:path+'  '+label(kind),note:[f.as,g.kind!=='step'?g.name:''].filter(Boolean).join(' · ')},stack)
     if(child.conditioning)routes(child.conditioning,path)
   }
 }
 function routes(raw,path){
   const c=resolveCondition(p,raw)
   if(!c.cases?.length&&c.default==='resume')return
   const g={kind:'route',name:word('后继选择','Routing'),note:path}
   for(const row of [...(c.cases||[]),{then:c.default}]){
     const test=row.is===undefined?word('默认','Default'):typeof row.is==='object'?JSON.stringify(row.is):String(row.is)
     if(typeof row.then==='string')leaf(g,{label:test+' → '+label(row.then)})
     else visit(row.then,test+' →',g)
   }
 }
 visit(def.body,id?'1':def.body.sequence?'':'1',{kind:'step',name:sequence})
 if(def.conditioning)routes(def.conditioning,'')
 return diagrams(root,groups,l)
}

export function executionTrees(s,l){
 const groups=[], p=s.program
 // Traverse the live task tree, so a replacement stays at its original
 // sequence position even when its new ID is numerically higher.
 function walk(t,owner,round,lane){
   if(t.type==='module')owner=t
   if(t.type==='iteration')round=t.index
   if(t.type==='lane')lane=t.as
   if(t.type==='node'){
     const key=[owner?.id,round,lane].join('/')
     if(groups.at(-1)?.key!==key)groups.push({key,kind:round?'loop':lane?'parallel':'step',
       name:owner?title(p,owner.definition):codeLabel('node',l),
       note:[round?null:lane,owner?.id,round?(l==='en'?'Round ':'轮次 ')+round:''].filter(Boolean).join(' · '),items:[]})
     groups.at(-1).items.push({label:title(p,t.definition),note:[t.id,codeLabel(t.stop_requested?'stop_requested':t.status,l),t.outcome].filter(v=>v!=null).join(' · ')})
   }
   for(const child of t.children)walk(s.tasks[child],owner,round,lane)
 }
 walk(s.tasks[s.root])
 return diagrams(l==='en'?'Execution':'执行路径',groups,l)
}
