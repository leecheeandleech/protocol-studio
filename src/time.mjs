// UTC is the storage representation. IANA zones describe the system that reported a fact.
export const systemTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
export function offsetMinutes(at, zone=systemTimeZone()) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(at))
  const v=Object.fromEntries(parts.map(p=>[p.type,p.value]))
  return Math.round((Date.UTC(+v.year,+v.month-1,+v.day,+v.hour,+v.minute,+v.second)-Math.floor(at/1000)*1000)/60000)
}
export function offsetLabel(n) {return 'UTC'+(n<0?'-':'+')+String(Math.floor(Math.abs(n)/60)).padStart(2,'0')+':'+String(Math.abs(n)%60).padStart(2,'0')}
export function timeContext(at=Date.now(),zone=systemTimeZone()) {return {time_zone:zone,offset_minutes:offsetMinutes(at,zone),client_sent_at:at}}
export function validTimeContext(raw,occurredAt=null) {
  if(raw==null)return null
  if(typeof raw!=='object'||typeof raw.time_zone!=='string'||!Number.isFinite(raw.client_sent_at))throw Error('Invalid system time zone')
  let expected;try{expected=offsetMinutes(raw.client_sent_at,raw.time_zone)}catch{throw Error('Invalid system time zone')}
  if(raw.offset_minutes!==expected)throw Error('Time zone offset does not match the timestamp')
  return {...timeContext(raw.client_sent_at,raw.time_zone),...(occurredAt==null?{}:{occurrence_offset_minutes:offsetMinutes(occurredAt,raw.time_zone)})}
}
export function formatTime(at,locale='zh',zone=systemTimeZone()) {
  if(at==null)return ''
  return new Intl.DateTimeFormat(locale==='zh'?'zh-CN':'en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(at))+' '+offsetLabel(offsetMinutes(at,zone))
}
export function localISO(at,zone=systemTimeZone()) {
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(at)
 const v=Object.fromEntries(parts.map(p=>[p.type,p.value]));return `${v.year}-${v.month}-${v.day}T${v.hour}:${v.minute}:${v.second}`+offsetLabel(offsetMinutes(at,zone)).slice(3)
}
export function localTimeToUTC(value,zone=systemTimeZone(),offset='') {
 const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value)
 if(!m)throw Error('time.invalid')
 const wall=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0)),wallISO=value.length===16?value+':00':value
 const offsets=new Set();for(let h=-36;h<=36;h+=3)offsets.add(offsetMinutes(wall+h*3600000,zone))
 let candidates=[...offsets].map(n=>({n,at:wall-n*60000})).filter(c=>localISO(c.at,zone).slice(0,19)===wallISO)
 if(offset){const match=/^(?:UTC)?([+-])(\d{2}):(\d{2})$/.exec(offset.trim());if(!match||+match[3]>59)throw Error('time.offsetInvalid');const n=(match[1]==='-'?-1:1)*(+match[2]*60 + +match[3]);candidates=candidates.filter(c=>c.n===n)}
 if(!candidates.length)throw Error('time.nonexistent')
 if(candidates.length>1)throw Error('time.ambiguous')
 return new Date(candidates[0].at).toISOString()
}
