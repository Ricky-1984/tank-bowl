import { el, teamBadge } from '../components/team-badge.js';
import { fixtureLabel } from '../components/continue-button.js';
import { scoringByQuarter, simulateMatch } from '../../engine/match-engine.js';
import {
  STAGE_LABELS, computeRecords, fixtureBoxScore, fixturePreparation, nextAction, nextUserFixture, recordFixtureResult, teamById,
} from '../../engine/season.js';
import { renderBoxScore } from '../components/box-score.js';
import { showChampionsModal } from '../components/champions-modal.js';
import { TACTIC_OPTIONS, injuredPlayers, trainingSummaryLabel } from '../../engine/management.js';
import { stadiumEffects } from '../../engine/stadium.js';
import { formatDate } from '../../engine/calendar.js';

const SCORING_LABEL = {
  touchdown: 'TOUCHDOWN!', 'pick-six': 'PICK-SIX!', 'fumble-return': 'FUMBLE RETURN TD!',
  'field-goal': 'FIELD GOAL', safety: 'SAFETY! +2',
  'extra-point': 'Extra point', 'two-point': 'Two-point!',
};

// La colonna OT compare solo quando la cronaca ha raggiunto e
// mostrato l'overtime (quarto 5); prima restano Q1-Q4 e Tot.
export function scoreQuarterLabels(shownEvents = []) {
  const hasOvertime = shownEvents.some((item) => Number(item?.quarter) >= 5);
  return hasOvertime
    ? ['Q1', 'Q2', 'Q3', 'Q4', 'OT', 'Tot']
    : ['Q1', 'Q2', 'Q3', 'Q4', 'Tot'];
}

function fixtureTitle(state, fixture) {
  const when = fixture.date ? ` · ${formatDate(fixture.date)} ${fixture.time}${fixture.primeTime ? ' · 📺 Prima TV' : ''}` : '';
  return fixture.stage === 'regular'
    ? `Giornata ${fixture.round}${when} · ${fixtureLabel(state, fixture)}`
    : `${STAGE_LABELS[fixture.stage]}${when} · ${fixtureLabel(state, fixture)}`;
}

// Infortuni del box score: ogni giocatore è attribuito alla sua
// squadra con logo e colori (badge) e il nome porta alla scheda.
// I vecchi salvataggi senza teamId vengono risolti cercando il
// giocatore nelle rose delle due squadre.
export function renderMatchInjuries(home, away, injuries = []) {
  const card = el('section', 'card management-warning match-injuries');
  card.append(el('h3', null, '🤕 Infortuni in partita'));
  const list = el('ul', 'match-injury-list');
  const teams = [home, away].filter(Boolean);
  const ordered = [...injuries].sort((a, b) =>
    teams.findIndex((team) => team.id === a.teamId)
    - teams.findIndex((team) => team.id === b.teamId));
  for (const injury of ordered) {
    const team = teams.find((candidate) => candidate.id === injury.teamId)
      ?? teams.find((candidate) => candidate.roster?.some((player) =>
        player.id === injury.playerId || player.name === injury.name));
    const row = el('li', 'match-injury-row');
    if (team) {
      const badge = teamBadge(team);
      badge.classList.add('match-injury-team');
      row.append(badge);
    } else {
      row.append(el('span', 'match-injury-team', 'Squadra non indicata'));
    }
    const player = el('a', 'match-injury-player', `${injury.name} (${injury.role})`);
    player.href = `#/giocatore/${encodeURIComponent(injury.playerId ?? '')}`;
    player.setAttribute('aria-label',
      `Scheda di ${injury.name}${team ? `, ${team.city} ${team.name}` : ''}`);
    const days = injury.days ?? (injury.weeks ? injury.weeks * 7 : null);
    row.append(player, el('span', 'match-injury-detail',
      `${injury.label}${days ? `, circa ${days} giorni` : ''}`));
    list.append(row);
  }
  card.append(list);
  return card;
}

function renderSavedBoxScore(root, ctx, fixtureId) {
  const fixture = ctx.state.schedule.find((candidate) => candidate.id === fixtureId);
  root.append(el('h2', null, 'Box score'));
  const back = el('a', 'button', '← Torna alla Lega');
  back.href = '#/lega';
  root.append(back);
  if (!fixture?.played || !fixture.boxScore) {
    root.append(el('p', 'muted', 'Risultato non trovato o partita non ancora giocata.'));
    return;
  }
  root.append(el('p', null, fixtureTitle(ctx.state, fixture)));
  const home = teamById(ctx.state, fixture.homeId);
  const away = teamById(ctx.state, fixture.awayId);
  if (fixture.injuries?.length) {
    root.append(renderMatchInjuries(home, away, fixture.injuries));
  }
  root.append(renderBoxScore(home, away, fixtureBoxScore(fixture)));
}

export function renderMatch(root, ctx, fixtureId = null) {
  if (fixtureId) {
    renderSavedBoxScore(root, ctx, fixtureId);
    return;
  }
  const state = ctx.state;
  const action = nextAction(state);
  root.append(el('h2', null, 'Partita'));
  if (action.type !== 'user-match') {
    const card = el('section', 'card');
    const next = nextUserFixture(state);
    card.append(el('h3', null, state.phase === 'season-end' ? 'Stagione conclusa' : 'Oggi non giochi'));
    card.append(el('p', 'muted', state.phase === 'season-end'
      ? 'Controlla campione, classifica e box score in Lega. Quando sei pronto inizia la nuova stagione.'
      : next
        ? `Prossima partita: ${fixtureTitle(state, next)}. Avanza giorno per giorno con Continua in alto.`
        : 'Nessuna tua partita in programma: avanza giorno per giorno con Continua in alto.'));
    const row = el('div', 'action-row match-actions');
    const league = el('a', 'button', 'Classifica');
    league.setAttribute('aria-label', 'Lega');
    league.href = '#/lega';
    row.append(league);
    card.append(row);
    root.append(card);
    const last = [...state.schedule].filter((fixture) => fixture.played
      && (fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId)).at(-1);
    if (last?.boxScore) {
      root.append(el('h3', null, 'Box score'));
      root.append(renderBoxScore(
        teamById(state, last.homeId), teamById(state, last.awayId), fixtureBoxScore(last),
      ));
    }
    return;
  }

  const fixture = action.fixture;
  const home = teamById(state, fixture.homeId);
  const away = teamById(state, fixture.awayId);
  const savedLive = state.liveMatch?.fixtureId === fixture.id && !fixture.played
    ? state.liveMatch : null;
  if (state.liveMatch && !savedLive) delete state.liveMatch;
  root.append(el('p', 'muted', fixtureTitle(state, fixture)));
  const pauseNotice = el('p', 'card live-pause-notice');
  pauseNotice.setAttribute('role', 'status');
  pauseNotice.hidden = !savedLive;
  if (savedLive) {
    pauseNotice.textContent = 'Partita in pausa: hai cambiato pagina o ricaricato. Premi “Riprendi partita” per continuare dalla stessa azione.';
  }
  root.append(pauseNotice);

  // Preparazione e velocità nella stessa card (richiesta Riccardo:
  // recuperare spazio, niente due card separate). A sinistra piano
  // gara e assenze con link diretti, a destra velocità, animazioni
  // e pulsanti partita compatti. A cronaca iniziata le scelte di
  // gestione si bloccano fino alla fine.
  const user = home.id === state.userTeamId ? home : away;
  const rival = user === home ? away : home;
  const prep = el('section', 'card match-prep');
  prep.append(el('h3', null, 'Preparazione'));
  const prepGrid = el('div', 'match-prep-grid');
  const prepInfo = el('div', 'match-prep-info');
  const tacticText = ['offense', 'defense', 'tempo', 'fourthDown'].map((group) =>
    TACTIC_OPTIONS[group].find((option) => option.id === user.tactics[group])?.label ?? user.tactics[group]).join(' · ');
  const userInjured = injuredPlayers(user);
  const oppInjured = injuredPlayers(rival);
  prepInfo.append(el('p', null,
    `Piano gara: ${tacticText}. Allenamento: ${trainingSummaryLabel(user)}. ` +
    `${userInjured.length ? `Tue assenze: ${userInjured.map((player) => `${player.name} (${player.role})`).join(', ')}.` : 'Nessuna tua assenza.'} ` +
    `${oppInjured.length ? `Assenze avversarie: ${oppInjured.map((player) => `${player.name} (${player.role})`).join(', ')}.` : 'Avversaria al completo.'}`));
  const prepActions = el('div', 'action-row match-actions');
  const tacticsLink = el('a', 'button', savedLive ? 'Tattiche (bloccate)' : 'Tattiche');
  tacticsLink.href = '#/tattiche';
  // Niente pulsante Allenamento in pagina partita (rifinitura):
  // resta solo Tattiche, a fine gara affiancato da Classifica.
  prepActions.append(tacticsLink);
  prepInfo.append(prepActions);

  const controls = el('form', 'controls match-controls');
  controls.innerHTML = `
    <fieldset class="speed-field">
      <legend>Velocità cronaca</legend>
      <div class="chip-group" aria-label="Scegli la velocità della cronaca">
        <label class="chip chip-radio"><input type="radio" name="speed" value="1" checked><span>x1</span></label>
        <label class="chip chip-radio"><input type="radio" name="speed" value="2"><span>x2</span></label>
        <label class="chip chip-radio"><input type="radio" name="speed" value="3"><span>x3</span></label>
      </div>
    </fieldset>
    <label class="check"><input type="checkbox" name="animations"> Animazioni punti</label>
    <div class="match-play-row">
      <button type="submit" class="button primary match-play-button">${savedLive ? 'Riprendi partita' : 'Gioca partita'}</button>
      <button type="button" class="button match-pause-button" aria-label="Metti in pausa la cronaca" hidden>⏸ Pausa</button>
    </div>`;
  const speedInputs = [...controls.querySelectorAll('[name=speed]')];
  const setSpeed = (speed) => { for (const input of speedInputs) input.checked = Number(input.value) === speed; };
  setSpeed([1, 2, 3].includes(savedLive?.speed) ? savedLive.speed : 1);
  controls.querySelector('[name=animations]').checked = state.settings.animations;
  prepGrid.append(prepInfo, controls);
  prep.append(prepGrid);
  root.append(prep);

  const scoreboard = el('section', 'card scoreboard');
  scoreboard.setAttribute('aria-label', 'Punteggio');
  const banner = el('div', 'score-banner');
  banner.setAttribute('aria-hidden', 'true');
  banner.hidden = true;
  const liveScore = el('p', 'visually-hidden');
  liveScore.setAttribute('aria-live', 'polite');
  const log = el('ol', 'match-log');
  log.setAttribute('aria-label', 'Cronaca della partita');
  const boxScoreSlot = el('div', 'box-score-slot');
  const afterSlot = el('div', 'action-row match-after');
  root.append(scoreboard, banner, liveScore, boxScoreSlot, afterSlot, log);

  let timer = null;
  let currentSpeed = [1, 2, 3].includes(savedLive?.speed) ? savedLive.speed : 1;
  let stepEvent = null;
  let liveIndex = Math.max(0, Number(savedLive?.index) || 0);
  let liveResult = null;
  const playButton = controls.querySelector('.match-play-button');
  const pauseButton = controls.querySelector('.match-pause-button');
  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function scoreTeam(team) {
    const record = computeRecords(state).get(team.id);
    const wrap = el('span', 'score-team');
    const wins = record?.wins ?? 0;
    const losses = record?.losses ?? 0;
    const recordLine = el('small', 'score-record', `${wins}-${losses}`);
    recordLine.setAttribute('aria-label', `${wins} vittorie e ${losses} sconfitte in stagione`);
    wrap.append(teamBadge(team), recordLine);
    return wrap;
  }
  function quarterTable(score, shownEvents) {
    const byQuarter = scoringByQuarter(shownEvents, home.id, away.id);
    const table = el('table', 'score-quarters');
    const caption = el('caption', 'visually-hidden',
      'Dettaglio dei punti fatti in ogni quarto');
    const head = el('thead');
    const headRow = el('tr');
    headRow.append(el('th', null, ''));
    const labels = scoreQuarterLabels(shownEvents);
    for (const label of labels) {
      const th = el('th', null, label);
      th.scope = 'col';
      headRow.append(th);
    }
    head.append(headRow);
    const body = el('tbody');
    [home, away].forEach((team, teamIndex) => {
      const row = el('tr');
      const name = el('th', null, team.name);
      name.scope = 'row';
      row.append(name);
      for (const points of byQuarter[teamIndex].slice(0, labels.length - 1)) {
        row.append(el('td', null, String(points)));
      }
      row.append(el('td', 'score-quarters-total', String(score[teamIndex])));
      body.append(row);
    });
    table.append(caption, head, body);
    return table;
  }
  function showScore(score, quarter, clock, shownEvents = []) {
    const main = el('div', 'score-main');
    main.append(
      scoreTeam(home), el('strong', 'score-num', String(score[0])),
      el('span', 'muted score-clock',
        quarter === 5 ? `Overtime · ${clock}`
          : quarter ? (clock ? `${quarter}° quarto · ${clock}` : String(quarter)) : '—'),
      el('strong', 'score-num', String(score[1])), scoreTeam(away),
    );
    scoreboard.replaceChildren(main, quarterTable(score, shownEvents));
  }
  showScore([0, 0], 1, '15:00');
  function eventRow(item) {
    return el('li', item.scoring ? 'event scoring' : `event ${item.type}`,
      `${item.quarter}°Q ${item.clock} — ${item.text}`);
  }
  function persistLive() {
    if (!liveResult) return;
    state.liveMatch = {
      fixtureId: fixture.id,
      index: liveIndex,
      speed: currentSpeed,
      animations: controls.querySelector('[name=animations]').checked,
    };
    ctx.save();
  }
  function pauseLive({ announce = true } = {}) {
    if (!stepEvent) return;
    clearInterval(timer);
    timer = null;
    globalThis.__tankBowlMatchTimer = null;
    stepEvent = null;
    persistLive();
    playButton.disabled = false;
    playButton.textContent = 'Riprendi partita';
    const headerContinue = document.querySelector('#header-continue');
    if (headerContinue) headerContinue.disabled = false;
    pauseButton.hidden = true;
    pauseNotice.hidden = false;
    pauseNotice.textContent = 'Partita in pausa. Puoi cambiare pagina: quando torni, premi “Riprendi partita” e la cronaca continua dalla stessa azione.';
    if (announce) liveScore.textContent = 'Cronaca in pausa. La partita non è persa.';
  }
  globalThis.__tankBowlMatchPause = () => pauseLive({ announce: false });
  pauseButton.addEventListener('click', () => pauseLive());
  if (savedLive) {
    liveResult = simulateMatch(home, away, { seed: fixture.seed, homeAdvantage: stadiumEffects(state, home).homeAdvantage, preparation: fixturePreparation(state, fixture) });
    liveIndex = Math.min(liveIndex, liveResult.events.length);
    for (const item of liveResult.events.slice(0, liveIndex)) log.prepend(eventRow(item));
    const last = liveResult.events[liveIndex - 1];
    if (last) showScore(last.score, last.quarter, last.clock, liveResult.events.slice(0, liveIndex));
    if (typeof savedLive.animations === 'boolean') {
      controls.querySelector('[name=animations]').checked = savedLive.animations;
    }
  }
  function restartTimer() {
    clearInterval(timer);
    timer = stepEvent ? setInterval(stepEvent, 900 / currentSpeed) : null;
    globalThis.__tankBowlMatchTimer = timer;
  }
  for (const input of speedInputs) input.addEventListener('change', () => {
    if (!input.checked) return;
    currentSpeed = Number(input.value);
    if (liveResult) persistLive();
    if (stepEvent) restartTimer();
  });
  function celebrate(scoring, speed) {
    if (!scoring || !controls.querySelector('[name=animations]').checked) return;
    banner.hidden = false;
    banner.textContent = `${SCORING_LABEL[scoring.kind] ?? 'PUNTI!'} ${scoring.teamName}`;
    banner.style.setProperty('--team-color', scoring.color);
    banner.style.setProperty('--team-accent', scoring.accent);
    banner.classList.remove('celebrate', 'celebrate-fast', 'celebrate-static');
    void banner.offsetWidth;
    banner.classList.add(reducedMotion ? 'celebrate-static' : speed >= 3 ? 'celebrate-fast' : 'celebrate');
    if (!reducedMotion && scoring.points >= 3) {
      for (let i = 0; i < (speed >= 3 ? 10 : 24); i++) {
        const piece = el('span', 'confetti');
        piece.style.left = `${Math.random() * 100}%`;
        piece.style.background = i % 2 ? scoring.color : scoring.accent;
        piece.style.animationDelay = `${Math.random() * 0.25}s`;
        banner.append(piece);
      }
    }
    setTimeout(() => { banner.hidden = true; }, reducedMotion ? 1600 : speed >= 3 ? 900 : 1800);
  }

  controls.addEventListener('submit', (event) => {
    event.preventDefault();
    if (fixture.played || stepEvent) return;
    clearInterval(timer);
    const resuming = Boolean(liveResult);
    if (!resuming) {
      currentSpeed = 1;
      setSpeed(1);
      liveIndex = 0;
      liveResult = simulateMatch(home, away, { seed: fixture.seed, homeAdvantage: stadiumEffects(state, home).homeAdvantage, preparation: fixturePreparation(state, fixture) });
      boxScoreSlot.replaceChildren();
      afterSlot.replaceChildren();
      log.replaceChildren();
      showScore([0, 0], 1, '15:00');
    }
    state.settings.animations = controls.querySelector('[name=animations]').checked;
    playButton.disabled = true;
    playButton.textContent = resuming ? 'Partita ripresa' : 'Partita in corso';
    const headerContinue = document.querySelector('#header-continue');
    if (headerContinue) {
      headerContinue.disabled = true;
      headerContinue.title = 'Continua non disponibile durante la cronaca';
      headerContinue.setAttribute('aria-label', 'Continua non disponibile durante la cronaca');
    }
    pauseButton.hidden = false;
    pauseNotice.hidden = true;
    const result = liveResult;
    persistLive();
    const step = () => {
      const item = result.events[liveIndex++];
      if (!item) {
        clearInterval(timer);
        timer = null;
        stepEvent = null;
        globalThis.__tankBowlMatchTimer = null;
        globalThis.__tankBowlMatchPause = null;
        delete state.liveMatch;
        liveResult = null;
        // A partita finita la Pausa sparisce del tutto, non resta
        // nascosta nella pagina.
        pauseButton.remove();
        tacticsLink.textContent = 'Tattiche';
        const winner = result.winnerId === home.id ? home : away;
        liveScore.textContent = `Partita finita: ${home.name} ${result.score[0]}, ${away.name} ${result.score[1]}. Vincono i ${winner.name}.`;
        recordFixtureResult(state, fixture, result);
        showScore(result.score, 'Fine', '', result.events);
        ctx.save();
        const boxScore = renderBoxScore(home, away, result);
        if (result.injuries?.length) {
          const notice = renderMatchInjuries(home, away, result.injuries);
          notice.append(el('p', 'muted', 'Dettagli in Allenamento → Squadra.'));
          boxScoreSlot.replaceChildren(notice, boxScore);
        } else {
          boxScoreSlot.replaceChildren(boxScore);
        }
        // A fine partita niente Continua in pagina: si avanza con
        // l'unico Continua in header. Classifica resta accanto a
        // Tattiche nella card Preparazione.
        const league = el('a', 'button', 'Classifica');
        league.setAttribute('aria-label', 'Lega');
        league.href = '#/lega';
        prepActions.append(league);
        playButton.remove();
        const headerContinue = document.querySelector('#header-continue');
        if (headerContinue) {
          headerContinue.disabled = false;
          headerContinue.title = 'Continua: avanza di un giorno';
          headerContinue.setAttribute('aria-label', 'Continua: avanza di un giorno');
        }
        afterSlot.replaceChildren();
        if (fixture.stage === 'final') {
          // Fine finale: modale campioni coi colori della vincente,
          // anche se è una CPU. Alla chiusura focus sul pulsante
          // per completare la giornata.
          showChampionsModal(winner, {
            animations: state.settings.animations,
            onClose: () => headerContinue?.focus({ preventScroll: false }),
          });
        } else {
          headerContinue?.focus({ preventScroll: false });
        }
        return;
      }
      log.prepend(eventRow(item));
      // Salva il punto esatto della cronaca: cambiando pagina o
      // ricaricando, la ripresa riparte da qui e non da zero.
      persistLive();
      showScore(item.score, item.quarter, item.clock, result.events.slice(0, liveIndex));
      if (item.scoring) {
        celebrate(item.scoring, currentSpeed);
        liveScore.textContent = `${item.text} Punteggio ${home.name} ${item.score[0]}, ${away.name} ${item.score[1]}.`;
      }
    };
    stepEvent = step;
    restartTimer();
  });
}
