// Relais simulé pour la version Jeux : IGDB (POST /igdb/<endpoint>, requêtes Apicalypse), Steam (/steam/appdetails) et Wikipédia.
// Les réponses ont la forme réelle d'IGDB (champs développés par « fields a.b »).
const day = 86400;
const now = () => Math.floor(Date.now() / 1000);
const genre = (id, name) => ({ id, name });
const plat = (id, abbreviation, name) => ({ id, abbreviation, name });
const PC = plat(6, 'PC', 'PC (Microsoft Windows)'), PS5 = plat(167, 'PS5', 'PlayStation 5'), PS4 = plat(48, 'PS4', 'PlayStation 4'), SWITCH = plat(130, 'Switch', 'Nintendo Switch');
export const GAMES = {
  1942: { id: 1942, name: 'Sorceleur Test 3', slug: 'sorceleur-test-3', first_release_date: 1431993600, summary: 'Geralt hunts monsters in a vast open world.', storyline: 'A long story in English.',
    cover: { image_id: 'cov1942' }, total_rating: 93.4, total_rating_count: 3000, aggregated_rating: 92, aggregated_rating_count: 80, rating: 94, rating_count: 2900,
    genres: [genre(12, 'Role-playing (RPG)'), genre(31, 'Adventure')], platforms: [PC, PS4, SWITCH], game_type: { type: 'Main Game' }, game_status: { status: 'Released' },
    themes: [{ name: 'Open world', slug: 'open-world' }, { name: 'Fantasy', slug: 'fantasy' }], game_modes: [{ name: 'Single player', slug: 'single-player' }],
    player_perspectives: [{ name: 'Third person', slug: 'third-person' }], involved_companies: [{ developer: true, publisher: false, company: { name: 'Studio Rouge' } }, { developer: false, publisher: true, company: { name: 'Éditeur Rouge' } }],
    franchises: [{ id: 50, name: 'Sorceleur' }], screenshots: [{ image_id: 'scr1' }, { image_id: 'scr2' }], artworks: [{ image_id: 'art1' }], videos: [{ video_id: 'abcDEF12345', name: 'Trailer' }],
    release_dates: [{ date: 1431993600, human: 'May 19, 2015', platform: PC, release_region: { region: 'worldwide' } }, { date: 1571702400, human: 'Oct 15, 2019', platform: SWITCH, release_region: { region: 'worldwide' } }],
    websites: [{ url: 'https://www.sorceleur.test', type: { type: 'Official Website' } }, { url: 'https://store.steampowered.com/app/292030', type: { type: 'Steam' } }, { url: 'https://www.gog.com/game/sorceleur', type: { type: 'GOG' } }],
    external_games: [{ uid: '292030', category: 1 }], age_ratings: [{ organization: { name: 'PEGI' }, rating_category: { rating: '18' } }],
    language_supports: [{ language: { locale: 'fr-FR' }, language_support_type: { name: 'Subtitles' } }],
    expansions: [{ id: 1943, name: 'Sorceleur Test 3 : Cœurs de pierre', first_release_date: 1444694400, cover: { image_id: 'cov1943' }, game_type: { type: 'Expansion' }, platforms: [PC] }],
    similar_games: [{ id: 2001, name: 'Âge du Dragon Test', first_release_date: 1416528000, cover: { image_id: 'cov2001' }, total_rating: 85, genres: [genre(12, 'RPG')] }] },
  2001: { id: 2001, name: 'Âge du Dragon Test', slug: 'age-du-dragon-test', first_release_date: 1416528000, summary: 'A party-based RPG.', cover: { image_id: 'cov2001' }, total_rating: 85, total_rating_count: 900,
    genres: [genre(12, 'Role-playing (RPG)')], platforms: [PC, PS4], game_type: { type: 'Main Game' } },
  3001: { id: 3001, name: 'Bolide Turbo', slug: 'bolide-turbo', first_release_date: 1700000000, summary: 'Arcade racing.', cover: { image_id: 'cov3001' }, total_rating: 72, total_rating_count: 120,
    genres: [genre(10, 'Racing')], platforms: [PS5, SWITCH], game_type: { type: 'Main Game' } },
  4001: { id: 4001, name: 'Étoile Lointaine', slug: 'etoile-lointaine', summary: 'A space game not released yet.', cover: { image_id: 'cov4001' }, total_rating: 0, total_rating_count: 0,
    genres: [genre(31, 'Adventure')], platforms: [PC, PS5], game_type: { type: 'Main Game' }, hypes: 500, future: 40 }
};
const withDates = (g) => (g.future ? Object.assign({}, g, { first_release_date: now() + g.future * day }) : g);
const all = () => Object.values(GAMES).map(withDates);
export const STEAM = { 292030: { appid: 292030, name: 'Sorceleur Test 3', short_description: 'Vous êtes Geralt de Riv, chasseur de monstres, dans un immense monde ouvert.' } };
const fulfill = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
export function createGamesMock(opts = {}) {
  const st = { requests: [] };
  async function handle(route) {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST' } });
    const body = req.postData() || '';
    st.requests.push({ path: url.pathname, body });
    if (opts.status) return fulfill(route, opts.status, { error: 'igdb-config' });
    if (url.pathname === '/steam/appdetails') { const id = url.searchParams.get('appids'); return fulfill(route, 200, STEAM[id] || { appid: Number(id), found: false }); }
    const m = /^\/igdb\/([a-z_]+)$/.exec(url.pathname);
    if (!m) return fulfill(route, 404, { error: 'path' });
    if (m[1] === 'game_time_to_beats') { const id = /game_id = (\d+)/.exec(body); return fulfill(route, 200, id && id[1] === '1942' ? [{ game_id: 1942, hastily: 180000, normally: 360000, completely: 619200, count: 42 }] : []); }
    if (m[1] !== 'games') return fulfill(route, 200, []);
    const byId = /where id = (\d+);/.exec(body);
    if (byId) return fulfill(route, 200, GAMES[byId[1]] ? [withDates(GAMES[byId[1]])] : []);
    let list = all();
    const search = /search "([^"]*)";/.exec(body);
    if (search) { const q = search[1].toLowerCase(); list = list.filter((g) => g.name.toLowerCase().includes(q)); }
    const franchise = /franchises = \((\d+)\)/.exec(body);
    if (franchise) list = list.filter((g) => (g.franchises || []).some((f) => String(f.id) === franchise[1]));
    const platform = /platforms = \((\d+)\)/.exec(body);
    if (platform) list = list.filter((g) => (g.platforms || []).some((p) => String(p.id) === platform[1]));
    const g = /genres = \((\d+)\)/.exec(body);
    if (g) list = list.filter((x) => (x.genres || []).some((y) => String(y.id) === g[1]));
    const after = /first_release_date > (\d+)/.exec(body);
    if (after) list = list.filter((x) => x.first_release_date > Number(after[1]));
    if (/sort total_rating desc/.test(body)) list.sort((a, b) => (b.total_rating || 0) - (a.total_rating || 0));
    return fulfill(route, 200, list.map(({ future, ...x }) => x));
  }
  return { state: st, handle };
}
export async function handleWikipedia(route) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ extract: 'Résumé Wikipédia en français du jeu.' }) });
}
