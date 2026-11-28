// Version Jeux : logique pure (conversion IGDB, requêtes, filtres, suivi, statistiques), exécutée depuis le HTML livré.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './helpers/load-core.mjs';

const { Core: C, Data: D } = loadCore();
const RAW = {
  id: 1942, name: 'The Witcher 3: Wild Hunt', first_release_date: 1431993600, summary: 'Geralt of Rivia…', cover: { image_id: 'co1wyy' }, total_rating: 93.4, total_rating_count: 3000,
  genres: [{ id: 12, name: 'Role-playing (RPG)' }, { id: 31, name: 'Adventure' }], platforms: [{ id: 6, name: 'PC (Microsoft Windows)', abbreviation: 'PC' }, { id: 48, name: 'PlayStation 4', abbreviation: 'PS4' }],
  game_type: { type: 'Main Game' }, external_games: [{ uid: '292030', category: 1 }, { uid: 'abc', category: 5 }],
  time_to_beat: { hastily: 180000, normally: 360000, completely: 619200, count: 50 },
  involved_companies: [{ developer: true, publisher: false, company: { name: 'CD Projekt RED' } }, { developer: false, publisher: true, company: { name: 'CD Projekt' } }],
  themes: [{ slug: 'open-world', name: 'Open world' }, { slug: 'fantasy', name: 'Fantasy' }], game_modes: [{ slug: 'single-player', name: 'Single player' }],
  websites: [{ url: 'https://www.thewitcher.com', type: { type: 'Official Website' } }, { url: 'javascript:alert(1)' }],
  dlcs: [{ id: 99, name: 'Hearts of Stone', first_release_date: 1444694400 }], similar_games: [{ id: 7, name: 'Dragon Age' }],
  language_supports: [{ language: { locale: 'fr-FR' }, language_support_type: { name: 'Subtitles' } }, { language: { locale: 'fr-FR' }, language_support_type: { name: 'Interface' } }]
};

describe('Jeux : conversion IGDB', () => {
  it('fiche complète : date, note sur 10, genres en français, Steam, durée en heures, studios, thèmes, liens sûrs', () => {
    const g = C.normalizeGameDetail(RAW);
    assert.equal(g.key, 'game-1942');
    assert.equal(g.date, '2015-05-19');
    assert.equal(g.voteAverage, 9.3);
    assert.deepEqual(g.genres, ['Jeu de rôle (RPG)', 'Aventure']);
    assert.deepEqual(g.platforms, ['PC', 'PS4']);
    assert.equal(g.steamId, '292030');
    assert.deepEqual(g.timeToBeat, { main: 50, extra: 100, full: 172, count: 50 });
    assert.deepEqual(g.developers, ['CD Projekt RED']);
    assert.deepEqual(g.publishers, ['CD Projekt']);
    assert.deepEqual(g.themes, ['Monde ouvert', 'Fantastique']);
    assert.deepEqual(g.modes, ['Solo']);
    assert.deepEqual(g.websites.map((w) => w.url), ['https://www.thewitcher.com'], 'lien non https écarté');
    assert.equal(g.dlcs[0].title, 'Hearts of Stone');
    assert.deepEqual(g.frenchSupport, ['Subtitles', 'Interface']);
    assert.equal(C.igdbImage(g.coverId), 'https://images.igdb.com/igdb/image/upload/t_cover_big/co1wyy.jpg');
    assert.equal(C.igdbImage('../evil'), null);
    assert.equal(C.normalizeGame({ id: 0 }), null);
  });
});

describe('Jeux : requêtes et filtres', () => {
  it('filtres lus avec prudence, années remises dans l’ordre', () => {
    assert.deepEqual(C.parseGameFilters({ platform: '6', genre: '12', from: '2020', to: '2010', rating: '8', sort: 'rating', all: '1' }),
      { platform: '6', genre: '12', from: '2010', to: '2020', rating: '8', sort: 'rating', all: true });
    assert.deepEqual(C.parseGameFilters({ platform: '999', genre: 'x', rating: '3', sort: 'nope' }), { platform: '', genre: '', from: '', to: '', rating: '', sort: '', all: false });
  });
  it('recherche : titre échappé, pas de tri IGDB ; découverte : tri et pagination', () => {
    const s = C.gameQuery('wit"cher', C.parseGameFilters({ platform: '6' }), 1, '2026-11-28');
    assert.match(s, /search "wit cher";/);
    assert.match(s, /where game_type = \(0,8,9,10,11\) & version_parent = null & platforms = \(6\);/);
    assert.doesNotMatch(s, /sort/);
    const d = C.gameQuery('', C.parseGameFilters({ sort: 'rating', genre: '12' }), 2, '2026-11-28');
    assert.match(d, /genres = \(12\) & total_rating_count >= 50/);
    assert.match(d, /sort total_rating desc; limit 30; offset 30;$/);
    assert.doesNotMatch(C.gameQuery('', C.parseGameFilters({ all: '1' }), 1, '2026-11-28'), /game_type =/, '« tout » garde DLC et extensions');
  });
  it('filtre local d’une liste de jeux', () => {
    const g = C.normalizeGame(RAW);
    assert.ok(C.matchesGameFilters(g, C.parseGameFilters({ platform: '48', genre: '12', from: '2015', rating: '9' })));
    assert.ok(!C.matchesGameFilters(g, C.parseGameFilters({ platform: '130' })));
    assert.ok(!C.matchesGameFilters(g, C.parseGameFilters({ to: '2014' })));
  });
});

describe('Jeux : suivi personnel', () => {
  it('statuts dont Abandonné, plateforme, heures (virgule acceptée), note perso', () => {
    let t = C.setGameStatus(C.emptyTrack('game', 1942), 'dropped', 10);
    assert.equal(C.computeItemState('game', null, t).status, 'dropped');
    assert.throws(() => C.setGameStatus(t, 'seen-ish', 11));
    t = C.setGameDetails(t, { platform: '  PC ', hours: '42,5', myRating: '8.7' }, 12);
    assert.deepEqual([t.platform, t.hours, t.myRating, t.lastActivityAt], ['PC', 42.5, 8.5, 12]);
    assert.equal(C.setGameDetails(t, { hours: '-3', myRating: '11' }, 13).hours, 0);
    assert.equal(C.setGameDetails(t, { myRating: '' }, 13).myRating, null);
  });
  it('sauvegarde : un jeu est validé, gardé et séparé des films et séries', () => {
    const raw = { schemaVersion: 1, tracking: {
      'game-1942': { favorite: true, trackingStatus: 'seen', platform: 'PS4', hours: 60, myRating: 9, lastActivityAt: 5 },
      'game-7': { trackingStatus: 'n-importe', watchlist: true },
      'movie-550': { trackingStatus: 'seen', lastActivityAt: 3 } },
      metadata: { 'game-1942': { title: 'The Witcher 3', coverId: 'co1wyy', genres: ['Jeu de rôle (RPG)'], platforms: ['PC'], platformIds: [6], date: '2015-05-19' } } };
    const { data } = D.sanitizeData(raw);
    assert.equal(data.tracking['game-1942'].hours, 60);
    assert.equal(data.tracking['game-1942'].trackingStatus, 'seen');
    assert.equal(data.tracking['game-7'].trackingStatus, null, 'statut inconnu ignoré');
    assert.equal(data.metadata['game-1942'].coverId, 'co1wyy');
    assert.deepEqual(Object.keys(C.scopeData(data, 'games').tracking).sort(), ['game-1942', 'game-7']);
    assert.deepEqual(Object.keys(C.scopeData(data, 'video').tracking), ['movie-550']);
    const st = C.computeGameStats(data, '2026-11-28');
    assert.deepEqual([st.total, st.seen, st.hours, st.averageRating, st.favorites, st.watchlist], [2, 1, 60, 9, 1, 1]);
    assert.deepEqual(st.topPlatforms, [['PS4', 1]]);
  });
});
