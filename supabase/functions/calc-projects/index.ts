// Admin-only, append-only library. Every operation requires a fresh server-side identity check.
const origin = 'https://xiaodi-k.github.io'
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type,authorization',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff'
}
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), {status, headers})
const fail = (error = 'invalid', status = 400) => reply({error}, status)
const fields: Record<string,string> = {
  wind:'fields terr advanced manual linked pick', glass:'fields mode gs plies',
  mullion:'fields mode type dims beam manual', rib:'state', transom:'fields state dims',
  ig:'fields', impact:'fields result camera', steel:'fields selected dims processes',
  base:'model activeCase', tables:'fields selected', embed:'model'
}
function safe(v: unknown, depth=0): boolean {
  if (depth > 10) return false
  if (v === null || typeof v === 'boolean') return true
  if (typeof v === 'number') return Number.isFinite(v) && Math.abs(v) < 1e14
  if (typeof v === 'string') return v.length <= 1000 && !/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v)
  if (Array.isArray(v)) return v.length <= 250 && v.every(x => safe(x,depth+1))
  return typeof v === 'object' && Object.entries(v).every(([k,x]) =>
    k.length <= 100 && !['__proto__','constructor','prototype'].includes(k) && !/[<>"'&]/.test(k) && safe(x,depth+1))
}
async function readBody(req: Request) {
  const stream = req.body?.getReader()
  if (!stream) return null
  const buf = new Uint8Array(49152)
  let size = 0
  while (true) {
    const {value,done} = await stream.read()
    if (done) break
    if (size + value.length > buf.length) { await stream.cancel(); return null }
    buf.set(value,size)
    size += value.length
  }
  return JSON.parse(new TextDecoder().decode(buf.subarray(0,size)))
}
Deno.serve(async req => {
  if (req.headers.get('origin') !== origin) return fail('origin',403)
  if (req.method === 'OPTIONS') return new Response(null,{status:204,headers})
  if (req.method !== 'POST' || !/^application\/json\b/i.test(req.headers.get('content-type')||'')) return fail()
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const admin = Deno.env.get('ADMIN_EMAIL')?.trim().toLowerCase()
  if (!url || !key || !admin) return fail('unavailable',503)
  const bearer = req.headers.get('authorization') || ''
  if (!/^Bearer [^\s]+$/i.test(bearer)) return fail('admin',401)
  try {
    const identity = await fetch(url+'/auth/v1/user', {
      headers:{apikey:key,Authorization:bearer}, signal:AbortSignal.timeout(8000)
    })
    if (!identity.ok) return identity.status >= 500 ? fail('unavailable',503) : fail('admin',401)
    const user = await identity.json()
    if (!user.id || !user.email_confirmed_at || user.email?.toLowerCase() !== admin) return fail('admin',403)
  } catch {return fail('unavailable',503)}
  const body = await readBody(req).catch(()=>null)
  if (!body || typeof body.module !== 'string' || !Object.hasOwn(fields,body.module)) return fail()
  const {module,action,id,template,payload,skip=0} = body
  const name = typeof body.name === 'string' ? body.name.trim().normalize('NFC') : ''
  if (name.length > 80 || /[\x00-\x1f<>\u202a-\u202e\u2066-\u2069]/.test(name) ||
      !Number.isInteger(skip) || skip < 0 || skip > 1000000) return fail()
  const params: Record<string,unknown> = {p_module:module,p_action:action,p_name:name,p_skip:skip}
  if (action === 'status') return reply({admin:true})
  if (action === 'save') {
    if (!name || typeof template !== 'string' || !/^\d{1,5}(\.\d{1,5}){1,2}$/.test(template) ||
        !payload || typeof payload !== 'object' || Array.isArray(payload) || !safe(payload)) return fail()
    const allowed = fields[module].split(' ')
    if (!allowed.every(k=>Object.hasOwn(payload,k)) || Object.keys(payload).length !== allowed.length) return fail()
    const bytes = new TextEncoder().encode('calc-projects:' + admin)
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
    params.p_fingerprint = Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')
    params.p_template = template
    params.p_payload = payload
  } else if (action === 'load') {
    if (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return fail()
    params.p_id = id
  } else if (action !== 'list' && !(action === 'history' && name)) return fail()
  try {
    const res = await fetch(url + '/rest/v1/rpc/calc_project_request', {
      method:'POST',headers:{apikey:key, Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify(params),signal:AbortSignal.timeout(10000)
    })
    if (!res.ok) return res.status === 400 ? fail() : fail('unavailable',503)
    const result = await res.json()
    if (result.error === 'rate') return fail('rate',429)
    if (result.error === 'missing') return fail('missing',404)
    return reply(result)
  } catch { return fail('unavailable',503) }
})
