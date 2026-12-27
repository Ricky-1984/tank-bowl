// Test notizie di lega, tab Squadre/Record carriera e PWA.
// Esegui: node tests/news-pwa-test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/state/game-state.js';
import {
  beginOffseason, continueSeason, simulateFixture, simulateSeason, standings,
} from '../src/engine/season.js';
import { autoDraftUserPick, simulateDraftUntilUser } from '../src/engine/market.js';
import { generateLeagueNews } from '../src/engine/news.js';
import { seasonLeaders } from '../src/engine/hall-of-fame.js';
import { careerLeaders, teamStatistics } from '../src/ui/pages/statistics.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Nessun dato, nessuna notizia inventata.
assert.deepEqual(generateLeagueNews(null), []);
assert.deepEqual(generateLeagueNews({}), []);
assert.deepEqual(generateLeagueNews({ teams: [] }), []);

// News lega32 sintetiche: confini 7ª/8ª per Conference, record
// V-P-N con pareggio, 14 seed e reseeding Divisional.
{
  const conferences = ['levante', 'ponente'];
  const divisions = ['est', 'nord', 'sud', 'ovest'];
  const teams = conferences.flatMap((conference) =>
    Array.from({ length: 16 }, (_, index) => ({
      id: `${conference}-${index + 1}`,
      city: conference,
      name: `Squadra ${index + 1}`,
      conference,
      division: divisions[index % 4],
      roster: [],
    })));
  const regular = Array.from({ length: 16 }, (_, index) => ({
    id: `regular-${index + 1}`,
    stage: 'regular',
    round: 1,
    homeId: `levante-${index + 1}`,
    awayId: `ponente-${index + 1}`,
    played: true,
    score: index === 0 ? [20, 20] : [24, 17],
    winnerId: index === 0 ? null : `levante-${index + 1}`,
  }));
  const state = {
    season: 2026, phase: 'regular', week: 2, userTeamId: 'levante-1',
    teams, schedule: regular,
    playoffs: { seedsByConference: { levante: [], ponente: [] }, seeds: [], championId: null },
  };
  const standingsItem = generateLeagueNews(state, { limit: Number.POSITIVE_INFINITY })
    .find((item) => item.kind === 'standings');
  assert.ok(standingsItem, 'notizia classifiche presente');
  assert.match(standingsItem.body, /East:/);
  assert.match(standingsItem.body, /West:/);
  assert.equal((standingsItem.body.match(/Confine playoff/g) ?? []).length, 2);
  assert.match(standingsItem.body, /\d+-\d+-\d+/, 'record V-P-N');
  assert.match(standingsItem.body, /in East Atlantic e \d+ª in Conference/);

  const seedsByConference = {
    levante: teams.filter((team) => team.conference === 'levante').slice(0, 7).map((team) => team.id),
    ponente: teams.filter((team) => team.conference === 'ponente').slice(0, 7).map((team) => team.id),
  };
  state.phase = 'divisional';
  state.playoffs = {
    seedsByConference,
    seeds: [...seedsByConference.levante, ...seedsByConference.ponente],
    championId: null,
  };
  state.schedule = [
    ...regular,
    { id: 'l-div-1', stage: 'divisional', conference: 'levante', homeId: 'levante-1', awayId: 'levante-7', homeSeed: 1, awaySeed: 7, played: false, score: null, winnerId: null },
    { id: 'l-div-2', stage: 'divisional', conference: 'levante', homeId: 'levante-3', awayId: 'levante-5', homeSeed: 3, awaySeed: 5, played: false, score: null, winnerId: null },
    { id: 'p-div-1', stage: 'divisional', conference: 'ponente', homeId: 'ponente-1', awayId: 'ponente-6', homeSeed: 1, awaySeed: 6, played: false, score: null, winnerId: null },
    { id: 'p-div-2', stage: 'divisional', conference: 'ponente', homeId: 'ponente-2', awayId: 'ponente-4', homeSeed: 2, awaySeed: 4, played: false, score: null, winnerId: null },
  ];
  const playoffItem = generateLeagueNews(state, { limit: Number.POSITIVE_INFINITY })
    .find((item) => item.kind === 'playoffs');
  assert.ok(playoffItem, 'notizia playoff presente');
  assert.match(playoffItem.title, /Divisional: sei n\. 1 East, bye Wild Card/);
  assert.match(playoffItem.body, /14 qualificate, sette per Conference/);
  // Una testa di serie e una prossima partita per riga: niente
  // elenchi uniti da " · " o " | " nelle news.
  assert.match(playoffItem.body, /Teste di serie East:\n1\. /);
  assert.match(playoffItem.body, /\n7\. /);
  assert.match(playoffItem.body, /Teste di serie West:\n1\. /);
  assert.match(playoffItem.body, /Prossime partite:\nEast: /);
  assert.doesNotMatch(playoffItem.body, / · | \| /);
  assert.match(playoffItem.body, /reseeding/);
  // Risultati playoff: una partita per riga anche nelle news.
  for (const fixture of state.schedule.filter((item) => item.stage === 'divisional')) {
    fixture.played = true; fixture.score = [24, 17]; fixture.winnerId = fixture.homeId;
  }
  const playoffResults = generateLeagueNews(state, { limit: Number.POSITIVE_INFINITY })
    .find((item) => item.kind === 'results');
  assert.equal(playoffResults.body.split('\n').length, 4, 'quattro risultati, quattro righe');
  assert.doesNotMatch(playoffResults.body, / · /);
}

// Inizio stagione: solo la notizia dai dati veri (squadre, prima
// partita utente), niente classifica/leader a zero partite.
{
  const state = createCareer({ seed: 'news-inizio' });
  const news = generateLeagueNews(state);
  assert.equal(news.length, 1);
  assert.equal(news[0].kind, 'season');
  assert.match(news[0].title, /Stagione 2026 al via/);
  assert.match(news[0].body, /32 squadre/);
  assert.match(news[0].body, /14 ai playoff, 7 per Conference, bye alla n\. 1/);
  assert.ok(news[0].fixtureId, 'prima partita utente collegata');
  assert.deepEqual(generateLeagueNews(state, { limit: 0 }), []);
}

// Dopo la prima giornata: risultati, classifica e leader dai dati veri.
{
  // Cerca un seed con utente in Monday night settimana 1: la
  // posizione casuale rende il seed storico non più garantito.
  let state = null;
  for (let i = 0; i < 200 && !state; i++) {
    const candidate = createCareer({ seed: `news-monday-${i}` });
    const first = candidate.schedule.find((fixture) => fixture.round === 1
      && (fixture.homeId === candidate.userTeamId || fixture.awayId === candidate.userTeamId));
    if (first?.slot === 'monday') state = candidate;
  }
  assert.ok(state, 'seed con utente Monday night trovato');
  const action = continueSeason(state, { jump: true });
  assert.equal(action.type, 'user-match');
  // Turno parziale: la notizia dichiara le partite giocate e quelle
  // restanti, senza elencare tutti i 16 punteggi in Home.
  const partial = generateLeagueNews(state).find((item) => item.kind === 'results');
  assert.match(partial.title, /Risultati settimana 1/);
  assert.match(partial.body, /partite giocate su 16|partita giocata su 16/);
  simulateFixture(state, action.fixture);

  const roundOneTotal = state.schedule.filter((fixture) => fixture.round === 1).length;
  assert.equal(roundOneTotal, 16);
  for (let i = 0; i < 60 && state.schedule.filter((fixture) => fixture.round === 1 && fixture.played).length < roundOneTotal; i++) {
    continueSeason(state);
  }
  assert.equal(state.schedule.filter((fixture) => fixture.round === 1 && fixture.played).length, 16);
  const news = generateLeagueNews(state, { limit: Number.POSITIVE_INFINITY });
  const kinds = news.map((item) => item.kind);
  assert.ok(kinds.includes('results'), `kinds: ${kinds}`);
  assert.ok(kinds.includes('standings'), `kinds: ${kinds}`);
  assert.ok(kinds.includes('leaders'), `kinds: ${kinds}`);
  assert.equal(new Set(news.map((item) => item.id)).size, news.length, 'id unici');
  assert.ok(news.every((item) => item.id && item.title && item.body));
  // Deterministico: stessa chiamata, stesso risultato.
  assert.deepEqual(generateLeagueNews(state, { limit: Number.POSITIVE_INFINITY }), news);
  assert.equal(generateLeagueNews(state, { limit: 2 }).length, 2);
  assert.ok(generateLeagueNews(state).length <= 6, 'limite predefinito');

  const results = news.find((item) => item.kind === 'results');
  assert.equal(results.title, 'Risultati settimana 1');
  assert.equal(results.fixtureId, action.fixture.id);
  assert.ok(results.body.includes(`${action.fixture.score[0]}–${action.fixture.score[1]}`),
    'punteggio vero della partita utente nei risultati');

  const table = standings(state);
  const standingsItem = news.find((item) => item.kind === 'standings');
  for (const leader of table.filter((row) => row.conferenceRank === 1)) {
    assert.ok(standingsItem.body.includes(`${leader.team.city} ${leader.team.name}`.trim()),
      'leader Conference veri in classifica');
  }
  assert.equal((standingsItem.body.match(/Confine playoff/g) ?? []).length, 2);
  assert.match(standingsItem.body, /East:/);
  assert.match(standingsItem.body, /West:/);
  assert.match(standingsItem.body, /La tua squadra è \d+ª in (East|West) (Atlantic|Central|Pacific|Mountain) e \d+ª in Conference \(\d+-\d+-\d+\)/);

  const [topPasser] = seasonLeaders(state, 'passYards', 1, 'total');
  const leaders = news.find((item) => item.kind === 'leaders');
  assert.ok(leaders.body.includes(topPasser.player.name), 'leader passate vero');
  assert.ok(leaders.body.includes(String(topPasser.value)), 'valore leader vero');
  // Un leader per riga.
  assert.ok(leaders.body.split('\n').length >= 2, 'leader uno per riga');
  assert.doesNotMatch(leaders.body, / · /);

  // Infortunio rilevante forzato: deve comparire, in testa per durata.
  const cpuTeam = state.teams.find((team) => !team.isUser);
  const hurt = cpuTeam.roster[0];
  hurt.injuryDays = 63;
  hurt.injuredWeeks = 9;
  hurt.injuryLabel = 'ginocchio contuso';
  const injuries = generateLeagueNews(state, { limit: Number.POSITIVE_INFINITY })
    .find((item) => item.kind === 'injuries');
  assert.ok(injuries, 'notizia infortuni presente');
  assert.ok(injuries.body.startsWith(hurt.name), 'infortunio più lungo per primo');
  assert.match(injuries.body, /fuori circa 63 giorni/);
  // Più infortunati rilevanti: uno per riga.
  const hurt2 = cpuTeam.roster[1];
  hurt2.injuryDays = 21; hurt2.injuredWeeks = 3; hurt2.injuryLabel = 'caviglia contusa';
  const injuries2 = generateLeagueNews(state, { limit: Number.POSITIVE_INFINITY })
    .find((item) => item.kind === 'injuries');
  assert.ok(injuries2.body.split('\n').some((line) => line.startsWith(hurt2.name)),
    'secondo infortunato su riga propria');
  assert.doesNotMatch(injuries2.body, / · /);

  // Aggregati squadra: coerenti con punteggi e box score salvati.
  const rows = teamStatistics(state);
  assert.equal(rows.length, 32);
  assert.ok(rows.every((row) => row.played === 1 && row.boxScoreGames === 1));
  const played = state.schedule.filter((fixture) => fixture.played);
  assert.equal(
    rows.reduce((sum, row) => sum + row.pointsFor, 0),
    played.reduce((sum, fixture) => sum + fixture.score[0] + fixture.score[1], 0),
  );
  assert.equal(
    rows.reduce((sum, row) => sum + row.totalYards, 0),
    played.reduce((sum, fixture) => sum
      + fixture.boxScore.teams[0].totalYards + fixture.boxScore.teams[1].totalYards, 0),
  );
  assert.equal(
    rows.reduce((sum, row) => sum + row.sacks, 0),
    played.reduce((sum, fixture) => sum
      + fixture.boxScore.teams[0].sacksTaken + fixture.boxScore.teams[1].sacksTaken, 0),
    'sack fatti = sack subiti dalle avversarie',
  );
  assert.ok(rows.every((row, index) => index === 0 || rows[index - 1].pointsFor >= row.pointsFor),
    'ordinate per punti fatti');
  const userRow = rows.find((row) => row.team.id === state.userTeamId);
  const userScored = action.fixture.homeId === state.userTeamId
    ? action.fixture.score[0] : action.fixture.score[1];
  assert.equal(userRow.pointsFor, userScored);
}

// Stagione completa: campione in testa, poi offseason/draft e carriera.
{
  const state = createCareer({ seed: 'news-stagione-completa' });
  simulateSeason(state);
  assert.equal(state.phase, 'season-end');
  const news = generateLeagueNews(state, { limit: Number.POSITIVE_INFINITY });
  assert.equal(news[0].kind, 'champion');
  const final = state.schedule.find((fixture) => fixture.stage === 'final');
  assert.equal(news[0].fixtureId, final.id);
  assert.ok(news[0].body.includes(`${final.score[0]}–${final.score[1]}`), 'punteggio finale vero');
  assert.match(news[0].body, /campo neutro/);
  assert.match(news[0].body, /Campione (East|West) da testa di serie n\. [1-7]/);
  const champion = state.teams.find((team) => team.id === state.playoffs.championId);
  assert.ok(news[0].title.includes(champion.name), 'campione vero nel titolo');

  assert.equal(beginOffseason(state), true);
  assert.equal(state.phase, 'offseason-draft');
  let market = generateLeagueNews(state).find((item) => item.kind === 'market');
  assert.ok(market, 'notizia draft in offseason');
  assert.match(market.title, /Draft \d{4}/);
  // Almeno una scelta reale, poi la notizia la racconta.
  simulateDraftUntilUser(state);
  if (!state.draft.picks.some((pick) => pick.prospectId)) autoDraftUserPick(state);
  const made = state.draft.picks.filter((pick) => pick.prospectId);
  assert.ok(made.length >= 1, 'almeno una scelta draft registrata');
  market = generateLeagueNews(state).find((item) => item.kind === 'market');
  assert.ok(market.title.includes(`${made.length} scelte su ${state.draft.picks.length}`));
  assert.ok(market.body.includes('Ultima scelta:'));

  // Carriera archiviata in offseason: leader dai careerStats veri.
  const [careerTop] = careerLeaders(state, 'passYards', 1);
  assert.ok(careerTop && careerTop.value > 0, 'record carriera dopo archivio stagione');
  assert.equal(careerLeaders(state, 'passYards', 5).length, 5);
}

// careerLeaders su stato minimo: ordine, limite, esclusione degli zero.
{
  const state = {
    teams: [{
      id: 'a', name: 'A',
      roster: [
        { id: 'p1', name: 'Uno', careerStats: { passYards: 100 } },
        { id: 'p2', name: 'Due', careerStats: { passYards: 300 } },
        { id: 'p3', name: 'Tre', careerStats: {} },
        { id: 'p4', name: 'Quattro' },
      ],
    }],
  };
  assert.deepEqual(
    careerLeaders(state, 'passYards', 5).map((row) => row.player.id),
    ['p2', 'p1'],
  );
  assert.deepEqual(teamStatistics({ teams: state.teams, schedule: [] })[0].played, 0);
}

// Pagina Statistiche: tab esterne, squadre ordinabili con link rosa,
// record carriera con modale riusata, scope giocatori mantenuti.
{
  const page = read('src/ui/pages/statistics.js');
  assert.match(page, /label: 'Giocatori'/);
  assert.match(page, /label: 'Squadre'/);
  assert.match(page, /label: 'Record carriera'/);
  assert.match(page, /STAT_SCOPES\.map/);
  assert.match(page, /teamStatistics\(ctx\.state\)/);
  assert.match(page, /#\/squadra\/\$\{encodeURIComponent\(row\.team\.id\)\}/);
  assert.match(page, /aria-sort/);
  assert.match(page, /careerLeaders\(ctx\.state, field, 5\)/);
  assert.match(page, /careerLeaders\(ctx\.state, field, Number\.POSITIVE_INFINITY\)/);
  assert.match(page, /Nessuna partita giocata finora/);
  assert.match(page, /Nessun record carriera ancora/);
}

// PWA: manifest valido, icona presente, service worker con precache.
{
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.name, 'Tank Bowl');
  assert.equal(manifest.short_name, 'Tank Bowl');
  assert.equal(manifest.start_url, 'gioco.html', 'app installata apre il gioco');
  assert.equal(manifest.scope, '.');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.theme_color && manifest.background_color);
  assert.equal(manifest.id, 'gioco.html');
  assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192'), 'icona 192');
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'any'), 'icona 512');
  assert.ok(manifest.icons.some((icon) => /maskable/.test(icon.purpose)), 'icona maskable');
  // Variante solo-testo: niente PNG (non pushabili dal connettore
  // GitHub, solo UTF-8); le SVG coprono any 192/512 e maskable 512,
  // come già provato da Riccardo installando da Chrome sul Pixel 10.
  assert.ok(manifest.icons.every((icon) => icon.type === 'image/svg+xml'), 'solo icone SVG nel manifest');
  assert.ok(manifest.icons.some((icon) => icon.src === 'assets/icon.svg' && icon.sizes === '192x192' && icon.purpose === 'any'), 'icona SVG 192 any');
  assert.ok(manifest.icons.some((icon) => icon.src === 'assets/icon.svg' && icon.sizes === '512x512' && icon.purpose === 'any'), 'icona SVG 512 any');
  assert.ok(manifest.icons.some((icon) => icon.src === 'assets/icon.svg' && icon.sizes === '512x512' && /maskable/.test(icon.purpose)), 'icona SVG maskable 512');

  const icon = read('assets/icon.svg');
  assert.match(icon, /<svg[^>]+viewBox="0 0 512 512"/);
  assert.match(icon, /#006d77/i, 'aqua');
  assert.match(icon, /#f26a21/i, 'arancio');

  const sw = read('service-worker.js');
  assert.match(sw, /tank-bowl-v\d+/);
  for (const url of [
    './index.html', './gioco.html', './manifest.webmanifest', './assets/icon.svg',
    './assets/css/style.css', './assets/css/match.css', './assets/css/season.css',
    './assets/css/management.css', './assets/css/market.css', './assets/css/stadium.css',
    './assets/vendor/three.module.min.js', './assets/vendor/three.core.min.js',
    './src/ui/components/install-app.js',
  ]) {
    assert.ok(sw.includes(`'${url}'`), `precache contiene ${url}`);
  }
  assert.doesNotMatch(sw, /icon-(192|512|maskable-512|180)\.png/, 'niente PNG in precache (variante solo-testo)');
  assert.match(sw, /addEventListener\('install'/);
  assert.match(sw, /addEventListener\('activate'/);
  assert.match(sw, /addEventListener\('fetch'/);
  assert.match(sw, /request\.mode === 'navigate'/, 'navigazione network-first');
  assert.match(sw, /caches\.delete/, 'pulizia vecchie cache');
  assert.doesNotMatch(sw, /serviceWorker\.register/, 'registrazione demandata ad app.js');
}

console.log('news-pwa-test: PASS');
