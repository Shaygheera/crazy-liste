/* Relais de Crazy Liste (Cloudflare Worker) : TMDB pour les films et séries, IGDB et Steam pour les jeux.
   Le site n'envoie jamais la clé TMDB : il envoie le ticket de connexion Google (jeton d'identité Firebase)
   de la personne connectée. Le relais vérifie ce ticket (signature Google, projet, expiration), ajoute la clé
   TMDB gardée en secret dans Cloudflare, interroge TMDB et renvoie la réponse.

   Réglages (relay/wrangler.toml et secrets Cloudflare) :
     TMDB_KEY             secret : clé API TMDB v3, ou jeton d'accès en lecture v4 (commence par « eyJ »)
     FIREBASE_PROJECT_ID  identifiant du projet Firebase dont les tickets sont acceptés
     ALLOWED_ORIGINS      adresses du site autorisées à appeler le relais depuis un navigateur (séparées par des virgules)
     ALLOWED_EMAILS       facultatif : seuls ces comptes Google (adresses vérifiées) sont acceptés ; vide = tout compte connecté
     IGDB_CLIENT_ID       secret : Client ID de l'application Twitch (dev.twitch.tv/console), pour IGDB
     IGDB_CLIENT_SECRET   secret : Client Secret de cette application. Le relais demande lui-même le jeton d'accès à Twitch,
                          le garde en mémoire et le renouvelle avant son expiration (ou si IGDB le refuse).

   Jeux :
     POST /igdb/<endpoint>        corps = requête IGDB (Apicalypse), endpoints de lecture autorisés seulement
     GET  /steam/appdetails?appids=<n>   description française d'un jeu sur la boutique Steam (nom et résumé seulement) */

const TMDB_API = 'https://api.themoviedb.org/3';
const GOOGLE_JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const CACHE_SECONDS = 600;       // réponses TMDB gardées 10 minutes dans le cache Cloudflare
const CLOCK_SKEW = 300;          // tolérance d'horloge pour les dates du ticket (secondes)
// Seules les parties de l'API TMDB utilisées par Crazy Liste, en lecture.
const ALLOWED_PATH = /^\/(movie|tv|search|discover|trending|collection|configuration|genre)(\/[A-Za-z0-9_\-]+){0,4}$/;
const IGDB_API = 'https://api.igdb.com/v4/';
const TWITCH_TOKEN = 'https://id.twitch.tv/oauth2/token';
const STEAM_DETAILS = 'https://store.steampowered.com/api/appdetails';
const GAMES_CACHE_SECONDS = 86400; // données de jeux gardées un jour dans le cache Cloudflare
const MAX_QUERY = 4000;            // taille maximale d'une requête IGDB
// Parties d'IGDB lues par le site, en lecture seule.
const IGDB_ENDPOINTS = new Set(['games', 'search', 'game_time_to_beats', 'external_games', 'platforms', 'genres', 'themes', 'game_modes', 'player_perspectives',
  'release_dates', 'involved_companies', 'companies', 'franchises', 'collections', 'covers', 'screenshots', 'artworks', 'game_videos', 'websites',
  'age_ratings', 'language_supports', 'popularity_primitives', 'game_types', 'multiquery']);

const enc = new TextEncoder();
function b64urlBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const b64urlJson = (s) => JSON.parse(new TextDecoder().decode(b64urlBytes(s)));

/* Clés publiques de Google, gardées une heure ; relues une fois si le ticket cite une clé inconnue (rotation). */
const jwksCache = { at: 0, keys: [] };
async function googleKeys(fetchImpl, nowMs, force) {
  if (!force && jwksCache.keys.length && nowMs - jwksCache.at < 3600000) return jwksCache.keys;
  const res = await fetchImpl(GOOGLE_JWKS);
  if (!res.ok) throw new Error('jwks');
  const json = await res.json();
  jwksCache.keys = Array.isArray(json.keys) ? json.keys : [];
  jwksCache.at = nowMs;
  return jwksCache.keys;
}
export function resetKeyCache() { jwksCache.at = 0; jwksCache.keys = []; }

/* Vérifie un jeton d'identité Firebase (RS256) selon la documentation Firebase. Renvoie son contenu, ou lève une erreur. */
export async function verifyIdToken(token, projectId, { fetchImpl = fetch, nowMs = Date.now() } = {}) {
  if (!projectId) throw new Error('config');
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('format');
  let header, payload;
  try { header = b64urlJson(parts[0]); payload = b64urlJson(parts[1]); } catch (e) { throw new Error('format'); }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('alg');
  const now = Math.floor(nowMs / 1000);
  if (payload.aud !== projectId) throw new Error('aud');
  if (payload.iss !== 'https://securetoken.google.com/' + projectId) throw new Error('iss');
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) throw new Error('sub');
  if (!(payload.exp > now)) throw new Error('expired');
  if (!(payload.iat <= now + CLOCK_SKEW)) throw new Error('iat');
  if (!(payload.auth_time <= now + CLOCK_SKEW)) throw new Error('auth_time');
  let jwk = (await googleKeys(fetchImpl, nowMs, false)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(fetchImpl, nowMs, true)).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
  if (!ok) throw new Error('signature');
  return payload;
}

const list = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const h = { Vary: 'Origin' };
  if (list(env.ALLOWED_ORIGINS).includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Headers'] = 'Authorization, Accept, Content-Type';
    h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}
const json = (status, body, headers) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });

/* Jeton d'accès IGDB (« client credentials » de Twitch) : gardé en mémoire jusqu'à une heure avant son expiration. */
const igdbToken = { value: '', exp: 0 };
export function resetIgdbToken() { igdbToken.value = ''; igdbToken.exp = 0; }
async function twitchToken(env, fetchImpl, nowMs, force) {
  if (!force && igdbToken.value && nowMs < igdbToken.exp) return igdbToken.value;
  const u = new URL(TWITCH_TOKEN);
  u.searchParams.set('client_id', env.IGDB_CLIENT_ID);
  u.searchParams.set('client_secret', env.IGDB_CLIENT_SECRET);
  u.searchParams.set('grant_type', 'client_credentials');
  const res = await fetchImpl(u.toString(), { method: 'POST' });
  if (!res.ok) throw new Error('twitch-' + res.status);
  const j = await res.json();
  if (!j || typeof j.access_token !== 'string') throw new Error('twitch-format');
  igdbToken.value = j.access_token;
  igdbToken.exp = nowMs + Math.max(60, Number(j.expires_in) - 3600) * 1000;
  return igdbToken.value;
}
async function sha256hex(text) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function cached(cache, ctx, key, produce) {
  if (cache) { const hit = await cache.match(key); if (hit) return { status: hit.status, body: await hit.text(), hit: true }; }
  const out = await produce();
  if (cache && out.status === 200) {
    const p = cache.put(key, new Response(out.body, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=' + GAMES_CACHE_SECONDS } }));
    if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p;
  }
  return out;
}
async function handleIgdb(request, env, ctx, { fetchImpl, nowMs, cache }, endpoint, cors) {
  if (request.method !== 'POST') return json(405, { error: 'method' }, cors);
  if (!IGDB_ENDPOINTS.has(endpoint)) return json(404, { error: 'path' }, cors);
  if (!env.IGDB_CLIENT_ID || !env.IGDB_CLIENT_SECRET) return json(501, { error: 'igdb-config' }, cors);
  const query = (await request.text()).trim();
  if (!query || query.length > MAX_QUERY) return json(400, { error: 'query' }, cors);
  const key = new Request('https://cache.crazy-liste/igdb/' + endpoint + '/' + (await sha256hex(query)));
  let out;
  try {
    out = await cached(cache, ctx, key, async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const token = await twitchToken(env, fetchImpl, nowMs, attempt > 0);
        const res = await fetchImpl(IGDB_API + endpoint, { method: 'POST', headers: { 'Client-ID': env.IGDB_CLIENT_ID, Authorization: 'Bearer ' + token, Accept: 'application/json', 'Content-Type': 'text/plain' }, body: query });
        if (res.status === 401 && attempt === 0) continue; // jeton révoqué ou expiré : un nouveau est demandé une fois
        return { status: res.status === 401 ? 502 : res.status, body: res.status === 401 ? JSON.stringify({ error: 'igdb-key' }) : await res.text() };
      }
      return { status: 502, body: JSON.stringify({ error: 'igdb-key' }) };
    });
  } catch (err) {
    return json(502, { error: String(err.message || '').startsWith('twitch') ? 'igdb-key' : 'igdb-network' }, cors);
  }
  return new Response(out.body, { status: out.status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=600', ...cors, ...(out.hit ? { 'X-Relay-Cache': 'HIT' } : {}) } });
}
/* Steam : seulement le nom et la description courte, en français, d'un jeu (l'API de la boutique n'accepte pas les appels du navigateur). */
async function handleSteam(request, env, ctx, { fetchImpl, cache }, url, cors) {
  if (request.method !== 'GET') return json(405, { error: 'method' }, cors);
  const id = url.searchParams.get('appids') || '';
  if (!/^\d{1,9}$/.test(id)) return json(400, { error: 'appids' }, cors);
  const key = new Request('https://cache.crazy-liste/steam/' + id);
  let out;
  try {
    out = await cached(cache, ctx, key, async () => {
      const res = await fetchImpl(STEAM_DETAILS + '?appids=' + id + '&l=french&cc=fr', { headers: { Accept: 'application/json' } });
      if (!res.ok) return { status: 502, body: JSON.stringify({ error: 'steam-' + res.status }) };
      const j = await res.json();
      const e = j && j[id];
      const d = e && e.success && e.data ? e.data : null;
      return { status: 200, body: JSON.stringify(d ? { appid: Number(id), name: String(d.name || '').slice(0, 300), short_description: String(d.short_description || '').slice(0, 3000) } : { appid: Number(id), found: false }) };
    });
  } catch (err) { return json(502, { error: 'steam-network' }, cors); }
  return new Response(out.body, { status: out.status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=3600', ...cors } });
}

export async function handle(request, env, ctx, { fetchImpl = fetch, nowMs = Date.now(), cache = (typeof caches !== 'undefined' ? caches.default : null) } = {}) {
  const cors = corsHeaders(request, env);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const url = new URL(request.url);
  const igdb = /^\/igdb\/([a-z_]{2,40})$/.exec(url.pathname);
  const steam = url.pathname === '/steam/appdetails';
  if (!igdb && !steam) {
    if (request.method !== 'GET') return json(405, { error: 'method' }, cors);
    if (!ALLOWED_PATH.test(url.pathname)) return json(404, { error: 'path' }, cors);
    if (!env.TMDB_KEY) return json(500, { error: 'relay-config' }, cors);
  }

  // 1. Ticket de connexion Google
  const auth = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+(\S+)$/.exec(auth);
  if (!m) return json(401, { error: 'token' }, cors);
  let claims;
  try { claims = await verifyIdToken(m[1], env.FIREBASE_PROJECT_ID, { fetchImpl, nowMs }); }
  catch (err) { return json(err.message === 'jwks' || err.message === 'config' ? 503 : 401, { error: 'token', reason: err.message }, cors); }
  const allowed = list(env.ALLOWED_EMAILS).map((e) => e.toLowerCase());
  if (allowed.length && !(claims.email_verified === true && allowed.includes(String(claims.email || '').toLowerCase()))) return json(403, { error: 'account' }, cors);

  if (igdb) return handleIgdb(request, env, ctx, { fetchImpl, nowMs, cache }, igdb[1], cors);
  if (steam) return handleSteam(request, env, ctx, { fetchImpl, cache }, url, cors);

  // 2. Requête TMDB : paramètres du site conservés (sauf toute clé), clé du relais ajoutée
  const params = new URLSearchParams(url.search);
  params.delete('api_key');
  params.sort();
  const publicUrl = TMDB_API + url.pathname + (params.toString() ? '?' + params : '');
  const cacheKey = new Request(publicUrl);
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return new Response(hit.body, { status: hit.status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors, 'X-Relay-Cache': 'HIT' } });
  }
  const headers = { Accept: 'application/json' };
  const tmdbUrl = new URL(publicUrl);
  if (/^eyJ/.test(env.TMDB_KEY)) headers.Authorization = 'Bearer ' + env.TMDB_KEY; else tmdbUrl.searchParams.set('api_key', env.TMDB_KEY);
  let res;
  try { res = await fetchImpl(tmdbUrl.toString(), { headers }); } catch (e) { return json(502, { error: 'tmdb-network' }, cors); }
  if (res.status === 401) return json(502, { error: 'tmdb-key' }, cors); // clé du relais refusée par TMDB : à corriger dans Cloudflare
  const body = await res.text();
  const out = new Response(body, { status: res.status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=' + CACHE_SECONDS, ...cors } });
  if (cache && res.status === 200) {
    const stored = new Response(body, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=' + CACHE_SECONDS } });
    const p = cache.put(cacheKey, stored);
    if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p;
  }
  return out;
}

export default { fetch: (request, env, ctx) => handle(request, env, ctx) };
