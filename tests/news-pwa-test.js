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

// Inizio stagione: solo la notizia dai dati veri (squadre, prima
// partita utente), niente classifica/leader a zero partite.
{
  const state = createCareer({ seed: 'news-inizio' });
  const news = generateLeagueNews(state);
  assert.equal(news.length, 1);
  assert.equal(news[0].kind, 'season');
  assert.match(news[0].title, /Stagione 2026 al via/);
  assert.match(news[0].body, /10 squadre/);
  assert.ok(news[0].fixtureId, 'prima partita utente collegata');
  assert.deepEqual(generateLeagueNews(state, { limit: 0 }), []);
}

// Dopo la prima giornata: risultati, classifica e leader dai dati veri.
{
  const state = createCareer({ seed: 'news-giornata-1' });
  const action = continueSeason(state, { jump: true });
  assert.equal(action.type, 'user-match');
  // Domenica giocata, posticipo utente lunedì ancora da giocare:
  // la notizia dichiara "finora" e la partita restante.
  const partial = generateLeagueNews(state).find((item) => item.kind === 'results');
  assert.match(partial.title, /finora/);
  assert.match(partial.body, /Restano 1 partite/);
  simulateFixture(state, action.fixture);

  for (let i = 0; i < 10 && state.schedule.filter((fixture) => fixture.round === 1 && fixture.played).length < 5; i++) {
    continueSeason(state);
  }
  assert.equal(state.schedule.filter((fixture) => fixture.round === 1 && fixture.played).length, 5);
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
  assert.equal(results.title, 'Risultati giornata 1');
  assert.equal(results.fixtureId, action.fixture.id);
  assert.ok(results.body.includes(`${action.fixture.score[0]}–${action.fixture.score[1]}`),
    'punteggio vero della partita utente nei risultati');

  const table = standings(state);
  const standingsItem = news.find((item) => item.kind === 'standings');
  assert.ok(standingsItem.body.includes(`${table[0].team.city} ${table[0].team.name}`.trim()),
    'leader vero in classifica');
  assert.ok(standingsItem.body.includes('Confine playoff'));
  assert.match(standingsItem.body, /La tua squadra è \d+ª/);

  const [topPasser] = seasonLeaders(state, 'passYards', 1, 'total');
  const leaders = news.find((item) => item.kind === 'leaders');
  assert.ok(leaders.body.includes(topPasser.player.name), 'leader passate vero');
  assert.ok(leaders.body.includes(String(topPasser.value)), 'valore leader vero');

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

  // Aggregati squadra: coerenti con punteggi e box score salvati.
  const rows = teamStatistics(state);
  assert.equal(rows.length, 10);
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
  assert.equal(manifest.icons.length, 1);
  assert.equal(manifest.icons[0].src, 'assets/icon.svg');
  assert.equal(manifest.icons[0].type, 'image/svg+xml');
  assert.match(manifest.icons[0].purpose, /maskable/);

  const icon = read('assets/icon.svg');
  assert.match(icon, /<svg[^>]+viewBox="0 0 512 512"/);
  assert.match(icon, /#006d77/i, 'aqua');
  assert.match(icon, /#f26a21/i, 'arancio');

  const sw = read('service-worker.js');
  assert.match(sw, /tank-bowl-v22/);
  for (const url of [
    './index.html', './gioco.html', './manifest.webmanifest', './assets/icon.svg',
    './assets/css/style.css', './assets/css/match.css', './assets/css/season.css',
    './assets/css/management.css', './assets/css/market.css', './assets/css/stadium.css',
  ]) {
    assert.ok(sw.includes(`'${url}'`), `precache contiene ${url}`);
  }
  assert.match(sw, /addEventListener\('install'/);
  assert.match(sw, /addEventListener\('activate'/);
  assert.match(sw, /addEventListener\('fetch'/);
  assert.match(sw, /request\.mode === 'navigate'/, 'navigazione network-first');
  assert.match(sw, /caches\.delete/, 'pulizia vecchie cache');
  assert.doesNotMatch(sw, /serviceWorker\.register/, 'registrazione demandata ad app.js');
}

console.log('news-pwa-test: PASS');
