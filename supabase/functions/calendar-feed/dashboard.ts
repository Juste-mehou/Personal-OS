// @ts-nocheck
// Paste this complete file into the Supabase calendar-feed editor.
// calendar-feed: fetches a private calendar address (ICS) for the workspace owner, because browsers
// may not download another site's calendar directly. Portable core: index.ts and dashboard.ts wrap it.
//
// Request:  POST {"url":"https://calendar.google.com/calendar/ical/.../basic.ics"} with the owner's
//           session (Authorization: Bearer <access token>, apikey: <publishable key>).
// Response: {"ics":"BEGIN:VCALENDAR..."} or {"error":"..."}.
// Only the account enabled as owner may use it (checked with public.pos_calendar_owner, migration 028),
// only https addresses on public host names are fetched, at most 5 MB, within 15 seconds.
const LIMIT = 5 * 1024 * 1024, REDIRECTS = 3;
const blockedHost = h => !h || /^(localhost|.*\.localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/i.test(h)
  || /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':') || /^\[/.test(h);

function checkAddress(raw) {
  let u; try { u = new URL(String(raw || '').trim().replace(/^webcal:/i, 'https:')); } catch { return { error: 'That is not a web address.' }; }
  if (u.protocol !== 'https:') return { error: 'Only https addresses can be fetched.' };
  if (blockedHost(u.hostname)) return { error: 'That host cannot be fetched.' };
  if (u.username || u.password) return { error: 'Addresses with a user name or password are not supported.' };
  return { url: u.href };
}

function createFeedHandler(env, fetchImpl = fetch) {
  const cors = origin => ({ 'Access-Control-Allow-Origin': origin || '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' });
  const reply = (origin, status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  return async request => {
    const origin = request.headers.get('origin');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== 'POST') return reply(origin, 405, { error: 'Use POST.' });
    const auth = request.headers.get('authorization') || '', key = request.headers.get('apikey') || env.SUPABASE_ANON_KEY || '';
    if (!/^Bearer \S+$/.test(auth)) return reply(origin, 401, { error: 'Sign in through Cloud sync first.' });
    try {
      const owner = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/rpc/pos_calendar_owner`, { method: 'POST', headers: { apikey: key, Authorization: auth, 'Content-Type': 'application/json' }, body: '{}' });
      if (!owner.ok || (await owner.json()) !== true) return reply(origin, 403, { error: 'This account is not the workspace owner.' });
    } catch { return reply(origin, 502, { error: 'Could not check the account.' }); }
    let body; try { body = await request.json(); } catch { return reply(origin, 400, { error: 'Send {"url": "..."}.' }); }
    let { url, error } = checkAddress(body?.url); if (error) return reply(origin, 400, { error });
    try {
      let response;
      for (let hop = 0; ; hop++) {
        response = await fetchImpl(url, { redirect: 'manual', headers: { Accept: 'text/calendar, text/plain, */*' }, signal: AbortSignal.timeout(15000) });
        if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
          if (hop >= REDIRECTS) return reply(origin, 502, { error: 'Too many redirects.' });
          const next = checkAddress(new URL(response.headers.get('location'), url).href); if (next.error) return reply(origin, 502, { error: next.error });
          url = next.url; continue;
        }
        break;
      }
      if (!response.ok) return reply(origin, 502, { error: `The calendar address answered ${response.status}${response.status === 404 ? ' (check the address; secret addresses change when reset)' : ''}.` });
      const reader = response.body.getReader(), chunks = []; let size = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > LIMIT) { reader.cancel(); return reply(origin, 413, { error: 'That calendar is larger than 5 MB.' }); } chunks.push(value); }
      const text = new TextDecoder().decode(chunks.length === 1 ? chunks[0] : chunks.reduce((a, c) => { const n = new Uint8Array(a.length + c.length); n.set(a); n.set(c, a.length); return n; }, new Uint8Array()));
      if (!/^\s*BEGIN:VCALENDAR/i.test(text)) return reply(origin, 422, { error: 'That address does not return a calendar (iCal). Use the calendar\'s private iCal address, not its web page.' });
      return reply(origin, 200, { ics: text });
    } catch (e) { return reply(origin, 504, { error: e?.name === 'TimeoutError' ? 'The calendar did not answer within 15 seconds.' : 'Could not fetch the calendar.' }); }
  };
}

Deno.serve(createFeedHandler(Deno.env.toObject(), fetch));
