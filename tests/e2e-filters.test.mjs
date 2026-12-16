// Recherche ciblée et découverte : logique des filtres (Node) puis parcours dans Chrome avec TMDB simulé.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './helpers/load-core.mjs';
import { launch, openApp, jsErrors, duplicateIds } from './helpers/browser.mjs';

const { Core: C } = loadCore();
const T = { timeout: 60000 };

describe('Filtres : lecture et requêtes', () => {
  it('valeurs invalides écartées, années remises dans l’ordre, statut réservé aux séries', () => {
    assert.deepEqual(C.parseSearchFilters({ type: 'anime', status: 'ended', from: '2020', to: '2010', genre: '10765', rating: '7', sort: 'rating' }),
      { type: 'anime', status: 'ended', from: '2010', to: '2020', genre: '10765', rating: '7', sort: 'rating', runtime: '' });
    assert.deepEqual(C.parseSearchFilters({ type: 'x', status: 'ended', from: '99', to: '3000', genre: '<b>', rating: '9', sort: 'hack' }),
      { type: 'all', status: 'any', from: '', to: '', genre: '', rating: '', sort: '', runtime: '' });
    assert.equal(C.parseSearchFilters({ type: 'movie', status: 'ended' }).status, 'any');
    assert.equal(C.parseSearchFilters({ type: 'movie', genre: '10765' }).genre, '', 'genre de série refusé pour les films');
    assert.equal(C.parseSearchFilters({ type: 'anime', genre: '16' }).genre, '', 'animation déjà implicite pour les anime');
  });
  it('durée des films : valeurs permises, refusée pour les séries, envoyée à TMDB ; « Tout » devient films seulement', () => {
    assert.equal(C.parseSearchFilters({ runtime: '90' }).runtime, '90');
    assert.equal(C.parseSearchFilters({ runtime: '95' }).runtime, '', 'valeur hors liste refusée');
    assert.equal(C.parseSearchFilters({ type: 'tv', runtime: '90' }).runtime, '', 'pas de durée pour les séries');
    const reqs = C.discoverRequests(C.parseSearchFilters({ runtime: '90' }), 1, '2026-11-21');
    assert.deepEqual(reqs.map((r) => r.type), ['movie']);
    assert.equal(reqs[0].params['with_runtime.lte'], '90');
    assert.equal(reqs[0].params['with_runtime.gte'], '1');
    assert.equal(C.discoverRequests(C.parseSearchFilters({ type: 'movie', runtime: 'long' }), 1, '2026-11-21')[0].params['with_runtime.gte'], '151');
    assert.ok(C.runtimeOk(80, '80') && !C.runtimeOk(81, '80') && C.runtimeOk(151, 'long') && !C.runtimeOk(150, 'long') && !C.runtimeOk(0, '120'));
    assert.ok(!C.matchesFilters({ type: 'tv', key: 'tv-1', date: '2020-01-01' }, C.parseSearchFilters({ runtime: '120' })), 'une série ne passe pas un filtre de durée');
    assert.ok(C.matchesFilters({ type: 'movie', key: 'movie-1', runtime: 112 }, C.parseSearchFilters({ runtime: '120' })));
  });
  it('anime terminés les mieux notés : une requête /discover/tv complète', () => {
    const [r, ...rest] = C.discoverRequests(C.parseSearchFilters({ type: 'anime', status: 'ended', from: '2010', rating: '8', sort: 'rating' }), 2, '2026-11-21');
    assert.equal(rest.length, 0);
    assert.equal(r.path, '/discover/tv');
    assert.deepEqual(r.params, { page: 2, include_adult: 'false', include_null_first_air_dates: 'false', with_genres: '16', with_original_language: 'ja',
      'first_air_date.gte': '2010-01-01', 'vote_average.gte': '8', 'vote_count.gte': '300', with_status: '3|4', sort_by: 'vote_average.desc' });
  });
  it('« Tout » interroge films et séries ; « Plus récents » exclut ce qui n’est pas sorti', () => {
    const reqs = C.discoverRequests(C.parseSearchFilters({ sort: 'newest' }), 1, '2026-11-21');
    assert.deepEqual(reqs.map((r) => r.path), ['/discover/movie', '/discover/tv']);
    assert.equal(reqs[0].params['primary_release_date.lte'], '2026-11-21');
    assert.equal(reqs[1].params.sort_by, 'first_air_date.desc');
  });
  it('seuil de votes assoupli par niveaux (périodes récentes)', () => {
    const f = C.parseSearchFilters({ type: 'anime', sort: 'rating' });
    assert.deepEqual([0, 1, 2].map((l) => C.discoverRequests(f, 1, '2026-11-21', l)[0].params['vote_count.gte']), ['300', '100', '30']);
    assert.deepEqual([0, 1, 2].map((l) => C.minVotesFor(C.parseSearchFilters({ type: 'movie', rating: '7' }), true, l)), [100, 30, 10]);
    assert.equal(C.minVotesFor(C.parseSearchFilters({ type: 'movie' }), true, 0), 0);
  });
  it('filtre local et tri des résultats d’une recherche par titre', () => {
    const anime = { key: 'tv-1', type: 'tv', date: '2015-04-05', genreIds: [16, 10765], originalLanguage: 'ja', voteAverage: 8.7 };
    const film = { key: 'movie-2', type: 'movie', date: '2001-01-01', genreIds: [27], voteAverage: 6.1 };
    const f = C.parseSearchFilters({ type: 'anime', status: 'ongoing', from: '2010', rating: '8' });
    assert.equal(C.matchesFilters(anime, f, 'Returning Series'), true);
    assert.equal(C.matchesFilters(anime, f, 'Ended'), false);
    assert.equal(C.matchesFilters(anime, f, undefined), false, 'statut inconnu : écarté plutôt que deviné');
    assert.equal(C.matchesFilters(film, C.parseSearchFilters({ type: 'movie', to: '2000' })), false);
    assert.deepEqual(C.sortResults([film, anime], 'rating').map((x) => x.key), ['tv-1', 'movie-2']);
    assert.deepEqual(C.sortResults([film, anime], 'oldest').map((x) => x.key), ['movie-2', 'tv-1']);
    assert.deepEqual(C.mergeResults([[film], [anime, film]], '').map((x) => x.key), ['movie-2', 'tv-1'], 'alternance sans doublon');
  });
});

describe('Découverte dans la page Recherche', () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(async () => { if (browser) await browser.close(); });
  const titles = (page) => page.$$eval('#search-results .card-title', (els) => els.map((e) => e.textContent));
  const settle = (page) => page.waitForFunction(() => !document.querySelector('#search-results [aria-busy="true"]'));

  it('sans titre : anime → terminés → mieux notés, filtres gardés dans l’adresse et au rechargement', T, async () => {
    const { page, errors, context, mock } = await openApp(browser, { hash: '#search' });
    await page.waitForSelector('#search-results .ideas');
    await page.locator('[data-action="search-type"][data-type="anime"]').click();
    await page.waitForFunction(() => location.hash === '#search?type=anime');
    await page.waitForSelector('#search-results .card');
    assert.deepEqual(await titles(page), ['Anime Bêta', 'Anime Oméga', 'Anime Sigma', 'Anime Bientôt', 'Anime Patience', 'Anime Mystère'], 'uniquement les anime japonais (pas le dessin animé américain)');
    await page.selectOption('select[data-filter="status"]', 'ended');
    await page.waitForFunction(() => location.hash === '#search?type=anime&status=ended');
    await settle(page);
    await page.waitForFunction(() => document.querySelectorAll('#search-results .card').length === 2);
    await page.selectOption('select[data-filter="sort"]', 'rating');
    await page.waitForFunction(() => location.hash === '#search?type=anime&status=ended&sort=rating');
    await settle(page);
    await page.waitForFunction(() => document.querySelector('#search-results .card-title').textContent === 'Anime Sigma');
    assert.deepEqual(await titles(page), ['Anime Sigma', 'Anime Bêta'], 'triés par note');
    assert.match(await page.locator('#search-results [role="status"]').textContent(), /Anime · terminés · triés : mieux notés/);
    const last = mock.state.requests.filter((r) => r.startsWith('/discover/tv')).pop();
    assert.match(last, /with_status=3%7C4/);
    assert.match(last, /sort_by=vote_average.desc/);
    await page.reload();
    await page.waitForSelector('#search-results .card');
    assert.equal(await page.locator('select[data-filter="status"]').inputValue(), 'ended');
    assert.deepEqual(await titles(page), ['Anime Sigma', 'Anime Bêta'], 'mêmes résultats après rechargement');
    await page.locator('[data-action="search-reset"]').click();
    await page.waitForFunction(() => location.hash === '#search?type=anime');
    assert.deepEqual(await duplicateIds(page), []);
    assert.deepEqual(jsErrors(errors), []);
    await context.close();
  });

  it('années et note : bornes appliquées ; aucun résultat expliqué ; idée de découverte en un clic', T, async () => {
    const { page, errors, context } = await openApp(browser, { hash: '#search?type=tv' });
    await page.waitForSelector('#search-results .card');
    await page.fill('input[data-filter="from"]', '2010');
    await page.press('input[data-filter="from"]', 'Enter');
    await page.waitForFunction(() => location.hash === '#search?type=tv&from=2010');
    await settle(page);
    await page.fill('input[data-filter="to"]', '2016');
    await page.press('input[data-filter="to"]', 'Enter');
    await page.waitForFunction(() => location.hash === '#search?type=tv&from=2010&to=2016');
    await settle(page);
    await page.waitForFunction(() => document.querySelectorAll('#search-results .card').length === 2);
    assert.deepEqual((await titles(page)).sort(), ['Anime Oméga', 'Dessin animé Kappa']);
    await page.selectOption('select[data-filter="rating"]', '8');
    await settle(page);
    await page.fill('input[data-filter="to"]', '2011');
    await page.press('input[data-filter="to"]', 'Enter');
    await page.waitForSelector('text=Aucun résultat : Séries · sortis de 2010 à 2011 · note 8+');
    await page.evaluate(() => { location.hash = '#search'; });
    await page.locator('[data-action="discover"]', { hasText: 'Anime terminés les mieux notés' }).click();
    await page.waitForFunction(() => location.hash === '#search?type=anime&status=ended&sort=rating');
    await page.waitForSelector('#search-results .card');
    assert.equal((await titles(page))[0], 'Anime Sigma');
    assert.deepEqual(jsErrors(errors), []);
    await context.close();
  });

  it('avec un titre : filtres appliqués aux résultats (statut lu dans la fiche), tri par note', T, async () => {
    const { page, errors, context } = await openApp(browser, { hash: '#search?q=anime' });
    await page.waitForSelector('#search-results .card');
    assert.equal((await titles(page)).length, 5);
    await page.locator('[data-action="search-type"][data-type="anime"]').click();
    await page.waitForFunction(() => location.hash === '#search?q=anime&type=anime');
    await settle(page);
    await page.waitForFunction(() => document.querySelectorAll('#search-results .card').length === 3);
    await page.selectOption('select[data-filter="status"]', 'ongoing');
    await settle(page);
    await page.waitForFunction(() => document.querySelectorAll('#search-results .card').length === 1);
    assert.deepEqual(await titles(page), ['Anime Oméga']);
    assert.match(await page.locator('#search-results [role="status"]').textContent(), /écarté\(s\) par tes filtres/);
    await page.selectOption('select[data-filter="status"]', 'any');
    await page.selectOption('select[data-filter="sort"]', 'rating');
    await settle(page);
    await page.waitForFunction(() => document.querySelector('#search-results .card-title').textContent === 'Anime Sigma');
    assert.deepEqual(await titles(page), ['Anime Sigma', 'Anime Oméga', 'Anime Bêta']);
    assert.deepEqual(jsErrors(errors), []);
    await context.close();
  });

  it('mieux notés sur une période récente : le seuil de votes s’assouplit au lieu de ne rien montrer', T, async () => {
    const { page, errors, context, mock } = await openApp(browser, { hash: '#search?type=anime&from=2015&sort=rating' });
    await page.waitForSelector('#search-results .card');
    assert.deepEqual(await titles(page), ['Anime Oméga', 'Anime Patience', 'Anime Bientôt', 'Anime Bêta', 'Anime Mystère'], 'anime sortis depuis 2015, triés par note');
    const thresholds = mock.state.requests.filter((r) => r.startsWith('/discover/tv')).map((r) => new URLSearchParams(r.split('?')[1]).get('vote_count.gte'));
    assert.deepEqual(thresholds, ['300', '100', '30'], 'moins de 10 titres : seuils assouplis jusqu’au plus souple');
    assert.match(await page.locator('#search-results').textContent(), /Peu de votes sur cette période : titres notés par au moins 30 personnes/);
    assert.deepEqual(jsErrors(errors), []);
    await context.close();
  });

  it('téléphone : filtres lisibles sans défilement horizontal', T, async () => {
    const { page, errors, context } = await openApp(browser, { hash: '#search?type=anime&status=ended', viewport: { width: 375, height: 812 } });
    await page.waitForSelector('#search-results .card');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'pas de débordement horizontal');
    assert.deepEqual(jsErrors(errors), []);
    await context.close();
  });
});

describe('Filtres des listes personnelles (Watchlist, Favoris, Bibliothèque)', () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(async () => { if (browser) await browser.close(); });
  it('mêmes filtres que la recherche : type, genre, note, années, diffusion, tri ; gardés dans l’adresse', T, async () => {
    const { page, errors, context } = await openApp(browser, { hash: '#home' });
    await page.waitForSelector('#rail-trending .card');
    for (const k of ['tv-201', 'movie-101', 'movie-102', 'tv-202', 'movie-103']) await page.locator(`#rail-trending [data-item-key="${k}"] [data-action="toggle-watchlist"]`).click();
    await page.evaluate(() => { location.hash = '#watchlist'; });
    await page.waitForSelector('.lib-filters');
    const keys = () => page.$$eval('.grid [data-item-key]', (els) => els.map((e) => e.dataset.itemKey).sort());
    const set = async (filter, value) => { await page.locator(`.lib-filters [data-filter="${filter}"]`).selectOption(value); await page.waitForTimeout(150); };
    assert.equal((await keys()).length, 5);
    await set('type', 'anime');
    assert.deepEqual(await keys(), ['tv-202'], 'anime seulement');
    await set('type', 'all');
    await set('genre', '35');
    assert.deepEqual(await keys(), ['movie-101'], 'genre Comédie');
    assert.match(await page.evaluate(() => location.hash), /^#watchlist\?genre=35$/, 'filtre gardé dans l’adresse');
    await page.reload();
    await page.waitForSelector('.lib-filters');
    assert.deepEqual(await keys(), ['movie-101'], 'filtre retrouvé après rechargement');
    await page.locator('[data-action="lib-reset"]').click();
    assert.equal((await keys()).length, 5, 'filtres effacés');
    await set('rating', '8');
    assert.deepEqual(await keys(), ['movie-101', 'movie-103'], 'note 8 et plus');
    await set('rating', '');
    await page.locator('.lib-filters [data-filter="from"]').fill('2020');
    await page.locator('.lib-filters [data-filter="from"]').dispatchEvent('change');
    await page.waitForTimeout(150);
    assert.deepEqual(await keys(), ['movie-101', 'movie-102', 'movie-103'], 'sortis depuis 2020');
    await page.locator('[data-action="lib-reset"]').click();
    await set('sort', 'oldest');
    assert.match(await page.$eval('.grid [data-item-key]', (e) => e.dataset.itemKey), /^tv-20[12]$/, 'plus anciens en premier');
    await set('type', 'tv');
    await set('air', 'ended');
    await page.waitForFunction(() => document.querySelectorAll('.grid [data-item-key]').length === 1 && !document.querySelector('[aria-busy="true"]'));
    assert.deepEqual(await keys(), ['tv-202'], 'séries terminées (statut lu sur la fiche TMDB)');
    await page.locator('[data-action="lib-status"][data-status="todo"]').click();
    assert.match(await page.evaluate(() => location.hash), /air=ended/, 'le filtre Vu / En cours / À voir garde les autres filtres');
    assert.deepEqual(jsErrors(errors), []);
    assert.deepEqual(await duplicateIds(page), []);
    await context.close();
  });
});

describe('Filtre de durée des films', () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(async () => { if (browser) await browser.close(); });
  it('découverte : durée envoyée à TMDB ; recherche par titre : durée lue sur la fiche ; Watchlist : même filtre', T, async () => {
    const { page, errors, context, mock } = await openApp(browser, { hash: '#search?type=movie' });
    await page.waitForSelector('.filters [data-filter="runtime"]');
    await page.locator('.filters [data-filter="runtime"]').selectOption('90');
    await page.waitForFunction(() => location.hash.includes('runtime=90'));
    await page.waitForFunction(() => document.querySelector('.grid .card') || document.querySelector('.empty'));
    const disc = mock.state.requests.filter((r) => r.startsWith('/discover/movie')).pop();
    assert.equal(new URLSearchParams(disc.split('?')[1]).get('with_runtime.lte'), '90');
    // recherche « alpha » : un film de 1 h 52 (fiche simulée), une série, une personne
    await page.evaluate(() => { location.hash = '#search?q=alpha&runtime=120'; });
    await page.waitForFunction(() => document.querySelectorAll('.grid .card').length === 1);
    assert.deepEqual(await page.$$eval('.grid [data-item-key]', (e) => e.map((x) => x.dataset.itemKey)), ['movie-101'], 'moins de 2 h : le film seul (pas la série)');
    assert.match(await page.locator('.grid .card').textContent(), /1 h 52/, 'durée affichée sur la carte');
    await page.evaluate(() => { location.hash = '#search?q=alpha&runtime=90'; });
    await page.waitForSelector('.empty');
    assert.equal(await page.locator('.grid .card').count(), 0, 'moins de 1 h 30 : écarté');
    // Watchlist
    await page.evaluate(() => { location.hash = '#home'; });
    await page.waitForSelector('#rail-trending .card');
    for (const k of ['movie-101', 'movie-102', 'tv-201']) await page.locator(`#rail-trending [data-item-key="${k}"] [data-action="toggle-watchlist"]`).click();
    await page.evaluate(() => { location.hash = '#watchlist?runtime=120'; });
    await page.waitForFunction(() => document.querySelectorAll('.grid .card').length === 2);
    assert.deepEqual((await page.$$eval('.grid [data-item-key]', (e) => e.map((x) => x.dataset.itemKey))).sort(), ['movie-101', 'movie-102']);
    await page.locator('.lib-filters [data-filter="runtime"]').selectOption('90');
    await page.waitForSelector('.empty');
    assert.match(await page.evaluate(() => location.hash), /runtime=90/);
    assert.deepEqual(jsErrors(errors), []);
    await context.close();
  });
});

describe('Watchlist : un titre commencé ou vu en sort', () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(async () => { if (browser) await browser.close(); });
  it('cœur : seul le passage de « à voir » à commencé, vu, terminé ou abandonné retire de la watchlist', () => {
    assert.equal(C.leavesWatchlist('todo', 'seen'), true);
    assert.equal(C.leavesWatchlist('todo', 'progress'), true);
    assert.equal(C.leavesWatchlist('todo', 'dropped'), true);
    assert.equal(C.leavesWatchlist('todo', 'todo'), false);
    assert.equal(C.leavesWatchlist('seen', 'seen'), false, 'remis en watchlist après l’avoir vu (pour le revoir) : il y reste');
    assert.equal(C.leavesWatchlist('progress', 'seen'), false);
  });

  it('film marqué vu : retiré de la watchlist, « Annuler » le remet ; série commencée : retirée', { timeout: 60000 }, async () => {
    const now = Date.now();
    const data = { schemaVersion: 1, preferences: { theme: 'dark' }, metadata: {},
      tracking: { 'movie-101': { type: 'movie', id: 101, inLibrary: false, watchlist: true, favorite: false, trackingStatus: null, seasons: {}, addedAt: now, lastActivityAt: now },
        'tv-201': { type: 'tv', id: 201, inLibrary: false, watchlist: true, favorite: false, trackingStatus: null, seasons: {}, addedAt: now, lastActivityAt: now } } };
    const { page, errors, context } = await openApp(browser, { hash: '#detail/movie/101', storage: { 'crazy-liste-v1': JSON.stringify(data) } });
    const store = () => page.evaluate(() => JSON.parse(localStorage.getItem('crazy-liste-v1')).tracking);
    await page.waitForSelector('[data-action="movie-status"]');
    await page.locator('[data-action="movie-status"][data-status="seen"]').click();
    let t = (await store())['movie-101'];
    assert.deepEqual([t.trackingStatus, t.watchlist, t.inLibrary], ['seen', false, true]);
    assert.match(await page.locator('.toast').last().textContent(), /retiré de la watchlist/);
    await page.locator('.toast [data-action="toast-action"]').last().click();
    t = (await store())['movie-101'];
    assert.deepEqual([t.trackingStatus, t.watchlist], [null, true], 'Annuler remet le film en watchlist, non vu');
    await page.evaluate(() => { location.hash = '#detail/tv/201'; });
    await page.waitForSelector('#season-1 .ep');
    await page.locator('[data-action="episode-menu"][data-season="1"][data-episode="1"]').click();
    await page.locator('.ep-menu [data-action="episode-status"][data-status="seen"]').click();
    t = (await store())['tv-201'];
    assert.equal(t.watchlist, false, 'série commencée : plus dans la watchlist');
    await page.locator('.detail-actions [data-action="toggle-watchlist"]').click();
    await page.locator('[data-action="episode-menu"][data-season="1"][data-episode="2"]').click();
    await page.locator('.ep-menu [data-action="episode-status"][data-status="seen"]').click();
    assert.equal((await store())['tv-201'].watchlist, true, 'remise en watchlist à la main pendant la série : elle y reste');
    assert.deepEqual(jsErrors(errors), []);
    await context.close();
  });
});

describe('Bouton « Vu » sur l’affiche et favori marqué vu', () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(async () => { if (browser) await browser.close(); });
  it('film : ✓ marque vu sans ouvrir la fiche, re-clic retire ; favori d’un film à voir = vu ; un film déjà en cours garde son statut', T, async () => {
    const { page, errors, context } = await openApp(browser, { hash: '#home' });
    const store = () => page.evaluate(() => JSON.parse(localStorage.getItem('crazy-liste-v1') || '{"tracking":{}}').tracking);
    await page.waitForSelector('#rail-popular-movies [data-item-key="movie-103"] .seen-btn');
    const seen = page.locator('#rail-popular-movies [data-item-key="movie-103"] .seen-btn');
    assert.equal(await seen.getAttribute('aria-pressed'), 'false');
    await seen.click();
    assert.equal(await page.evaluate(() => location.hash), '#home', 'la fiche ne s’ouvre pas');
    assert.equal(await page.locator('#rail-popular-movies [data-item-key="movie-103"] .seen-btn').getAttribute('aria-pressed'), 'true');
    assert.equal((await store())['movie-103'].trackingStatus, 'seen');
    await page.locator('#rail-popular-movies [data-item-key="movie-103"] .seen-btn').click();
    assert.equal((await store())['movie-103'], undefined, 'retirer « Vu » d’un film sans favori ni watchlist le sort de la liste');
    await page.locator('#rail-popular-movies [data-item-key="movie-102"] [data-action="toggle-favorite"]').first().click();
    let t = (await store())['movie-102'];
    assert.deepEqual([t.favorite, t.trackingStatus], [true, 'seen'], 'favori = vu');
    await page.locator('.toast [data-action="toast-action"]').last().click();
    assert.equal((await store())['movie-102'], undefined, 'Annuler retire le favori et le « Vu »');
    assert.deepEqual(jsErrors(errors), []);
    assert.deepEqual(await duplicateIds(page), []);
    await context.close();
  });
});
