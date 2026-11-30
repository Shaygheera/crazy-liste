// Version Jeux de bout en bout dans Chrome : relais simulé (IGDB, Steam, Wikipédia), bascule d'univers, fiche, suivi, listes, statistiques.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, jsErrors, store, duplicateIds } from './helpers/browser.mjs';

let browser;
before(async () => { browser = await launch(); });
after(async () => { if (browser) await browser.close(); });
const T = { timeout: 60000 };
const go = (page, hash) => page.evaluate((h) => { location.hash = h; }, hash);
const titles = (page, sel = '.grid .card .card-title') => page.$$eval(sel, (e) => e.map((x) => x.textContent));

describe('Jeux : bascule et accueil', () => {
  it('le bouton en haut à droite change d’univers : menu, recherche, panneau de gauche ; le dernier univers est rouvert', T, async () => {
    const { page, errors, context } = await openApp(browser, { hash: '#home' });
    await page.waitForSelector('#rail-trending .card');
    assert.equal(await page.locator('[data-universe-link="video"]').getAttribute('aria-current'), 'true');
    await page.locator('[data-universe-link="games"]').click();
    await page.waitForSelector('#rail-g-recent .card');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.universe), 'games');
    assert.ok(await page.locator('.nav-games').isVisible());
    assert.equal(await page.locator('.nav-video').isVisible(), false);
    assert.equal(await page.locator('#search-input').getAttribute('placeholder'), 'Rechercher un jeu…');
    assert.match(await page.locator('#stats-panel').textContent(), /Terminés/);
    assert.ok((await titles(page, '#rail-g-recent .card-title')).includes('Sorceleur Test 3'));
    await page.goto(page.url().split('#')[0]); // rouvrir le site sans adresse de page
    await page.waitForSelector('#rail-g-recent .card');
    assert.match(await page.evaluate(() => location.hash), /^#jeux$/, 'sans adresse : dernier univers utilisé');
    await page.locator('[data-universe-link="video"]').click();
    await page.waitForSelector('#rail-trending .card');
    assert.match(await page.locator('#stats-panel').textContent(), /Vu/);
    assert.deepEqual(jsErrors(errors), []);
    assert.deepEqual(await duplicateIds(page), []);
    await context.close();
  });
});

describe('Jeux : recherche, fiche et suivi', () => {
  it('recherche avec filtres ; la barre de recherche cherche des jeux dans l’univers Jeux', T, async () => {
    const { page, errors, context, games } = await openApp(browser, { hash: '#jeux' });
    await page.waitForSelector('#rail-g-recent .card');
    await page.locator('#search-input').fill('bolide');
    await page.locator('#search-input').press('Enter');
    await page.waitForFunction(() => location.hash.startsWith('#jeux/recherche'));
    await page.waitForSelector('.grid .card');
    assert.deepEqual(await titles(page), ['Bolide Turbo']);
    await go(page, '#jeux/recherche');
    await page.waitForSelector('.g-filters');
    await page.locator('.g-filters [data-filter="platform"]').selectOption('130');
    await page.waitForFunction(() => location.hash.includes('platform=130'));
    await page.waitForSelector('.grid .card');
    assert.deepEqual((await titles(page)).sort(), ['Bolide Turbo', 'Sorceleur Test 3']);
    assert.ok(games.state.requests.some((r) => /platforms = \(130\)/.test(r.body)), 'filtre envoyé à IGDB');
    assert.deepEqual(jsErrors(errors), []);
    await context.close();
  });

  it('fiche complète : résumé français Steam, durée de jeu, studios, boutiques ; statut, plateforme, heures, note', T, async () => {
    const { page, errors, context } = await openApp(browser, { hash: '#detail/game/1942' });
    await page.waitForSelector('#g-track');
    assert.equal(await page.locator('h1').textContent(), 'Sorceleur Test 3');
    await page.waitForFunction(() => /Steam/.test(document.getElementById('g-summary').textContent));
    assert.match(await page.locator('#g-summary').textContent(), /Vous êtes Geralt de Riv/);
    assert.match(await page.locator('[aria-label="Durée de jeu estimée"], [aria-label="Durée de jeu"]').first().textContent(), /Histoire principale\s*50 h/);
    assert.match(await page.locator('.g-facts').textContent(), /Studio Rouge/);
    assert.match(await page.locator('.g-facts').textContent(), /PEGI 18/);
    assert.match(await page.locator('.where').textContent(), /Steam[\s\S]*GOG/);
    await page.locator('[data-action="game-status"][data-status="dropped"]').click();
    assert.equal(await page.locator('#g-track .status').textContent(), 'Abandonné');
    await page.locator('[data-action="game-status"][data-status="progress"]').click();
    await page.locator('#g-track [data-field="platform"]').selectOption('PC');
    await page.locator('#g-track [data-field="hours"]').fill('42,5');
    await page.locator('#g-track [data-field="hours"]').press('Enter');
    await page.locator('#g-track [data-field="hours"]').dispatchEvent('change');
    await page.locator('#g-track [data-field="myRating"]').selectOption('9.5');
    const t = (await store(page)).tracking['game-1942'];
    assert.deepEqual([t.trackingStatus, t.platform, t.hours, t.myRating], ['progress', 'PC', 42.5, 9.5]);
    assert.match(await page.locator('#g-track').textContent(), /85 % de l’histoire principale/);
    assert.equal((await store(page)).metadata['game-1942'].coverId, 'cov1942', 'jaquette gardée pour les listes');
    await page.locator('.detail-actions [data-action="toggle-favorite"]').click();
    assert.match(await page.locator('#resume-panel-list').textContent(), /Sorceleur Test 3[\s\S]*PC · 42,5 h sur ~50 h/);
    await page.locator('[data-action="game-remove"]').click();
    assert.equal((await store(page)).tracking['game-1942'], undefined, 'retiré de la liste');
    assert.deepEqual(jsErrors(errors), []);
    assert.deepEqual(await duplicateIds(page), []);
    await context.close();
  });

  it('sans Steam : résumé Wikipédia en français', T, async () => {
    const { page, errors, context } = await openApp(browser, { hash: '#detail/game/3001' });
    await page.waitForSelector('#g-track');
    await page.waitForFunction(() => !/Recherche d’un résumé/.test(document.getElementById('g-summary').textContent));
    const txt = await page.locator('#g-summary').textContent();
    assert.ok(/Résumé Wikipédia en français/.test(txt) || /Arcade racing/.test(txt), 'Wikipédia si relié, sinon texte IGDB');
    assert.deepEqual(jsErrors(errors), []);
    await context.close();
  });
});

describe('Jeux : mes listes et statistiques', () => {
  it('bibliothèque filtrée (statut, plateforme IGDB, ma plateforme), à venir, en cours, statistiques ; les films restent à part', T, async () => {
    const now = Date.now();
    const tr = (status, extra) => Object.assign({ type: 'game', inLibrary: true, trackingStatus: status, addedAt: now - 1000, lastActivityAt: now - 500 }, extra);
    const meta = (id, title, date, platforms, platformIds, genres, genreIds) => ({ key: 'game-' + id, type: 'game', id, title, date, year: date.slice(0, 4), coverId: 'cov' + id, platforms, platformIds, genres, genreIds, voteAverage: 8 });
    const future = new Date(now + 40 * 86400000).toISOString().slice(0, 10);
    const data = { schemaVersion: 1, preferences: { theme: 'dark' },
      tracking: { 'game-1942': tr('seen', { platform: 'PC', hours: 60, myRating: 9, favorite: true, seenAt: now - 2000 }), 'game-3001': tr('progress', { platform: 'Nintendo Switch', hours: 5 }),
        'game-2001': tr('dropped', { platform: 'PC', hours: 3 }), 'game-4001': Object.assign(tr(null), { inLibrary: false, watchlist: true }), 'movie-101': { type: 'movie', inLibrary: true, trackingStatus: 'seen', lastActivityAt: now } },
      metadata: { 'game-1942': meta(1942, 'Sorceleur Test 3', '2015-05-19', ['PC', 'PS4', 'Switch'], [6, 48, 130], ['Jeu de rôle (RPG)'], [12]),
        'game-3001': meta(3001, 'Bolide Turbo', '2023-11-14', ['PS5', 'Switch'], [167, 130], ['Course'], [10]),
        'game-2001': meta(2001, 'Âge du Dragon Test', '2014-11-18', ['PC', 'PS4'], [6, 48], ['Jeu de rôle (RPG)'], [12]),
        'game-4001': meta(4001, 'Étoile Lointaine', future, ['PC', 'PS5'], [6, 167], ['Aventure'], [31]) } };
    const { page, errors, context } = await openApp(browser, { hash: '#jeux/liste', storage: { 'crazy-liste-v1': JSON.stringify(data) } });
    await page.waitForSelector('.g-filters');
    assert.equal((await titles(page)).length, 4, 'les films ne sont pas dans la liste des jeux');
    await page.locator('.chip-btn', { hasText: 'Abandonné' }).click();
    await page.waitForFunction(() => location.hash.includes('status=dropped') && document.querySelectorAll('.grid .card').length === 1);
    assert.deepEqual(await titles(page), ['Âge du Dragon Test']);
    await go(page, '#jeux/liste?platform=130');
    await page.waitForFunction(() => document.querySelectorAll('.grid .card').length === 2);
    assert.deepEqual((await titles(page)).sort(), ['Bolide Turbo', 'Sorceleur Test 3']);
    await go(page, '#jeux/liste');
    await page.waitForSelector('[data-filter="mine"]');
    await page.locator('[data-filter="mine"]').selectOption('PC');
    await page.waitForFunction(() => location.hash.includes('mine=PC') && document.querySelectorAll('.grid .card').length === 2);
    assert.deepEqual((await titles(page)).sort(), ['Sorceleur Test 3', 'Âge du Dragon Test']);
    await go(page, '#jeux/a-venir');
    await page.waitForSelector('.agenda-group');
    assert.match(await page.locator('.view').textContent(), /Étoile Lointaine/);
    await go(page, '#jeux/en-cours');
    await page.waitForSelector('.resume-page');
    assert.match(await page.locator('.resume-page').textContent(), /Bolide Turbo[\s\S]*Nintendo Switch · 5 h/);
    await go(page, '#jeux/stats');
    await page.waitForSelector('.insight-tiles');
    const tiles = await page.locator('.insight-tiles').textContent();
    assert.match(tiles, /1\s*Terminés/);
    assert.match(tiles, /1\s*Abandonnés/);
    assert.match(tiles, /68 h\s*Temps de jeu noté/);
    assert.match(await page.locator('.insight-grid').textContent(), /PC\s*2/);
    await go(page, '#library');
    await page.waitForSelector('.grid .card');
    assert.deepEqual(await page.$$eval('.grid [data-item-key]', (e) => e.map((x) => x.dataset.itemKey)), ['movie-101'], 'les jeux ne sont pas dans la bibliothèque des films');
    assert.deepEqual(jsErrors(errors), []);
    await context.close();
  });

  it('relais sans codes Twitch : message clair', T, async () => {
    const { page, context } = await openApp(browser, { hash: '#jeux', gamesMock: { status: 501 } });
    await page.waitForSelector('.error-box');
    assert.match(await page.locator('.error-box').first().textContent(), /codes Twitch/);
    await context.close();
  });
});
