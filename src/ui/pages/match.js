import { el, teamBadge } from '../components/team-badge.js';
import { continueButton, fixtureLabel } from '../components/continue-button.js';
import { simulateMatch } from '../../engine/match-engine.js';
import {
  STAGE_LABELS, computeRecords, fixtureBoxScore, nextAction, recordFixtureResult, teamById,
} from '../../engine/season.js';
import { renderBoxScore } from '../components/box-score.js';

const SCORING_LABEL = {
  touchdown: 'TOUCHDOWN!', 'pick-six': 'PICK-SIX!', 'fumble-return': 'FUMBLE RETURN TD!',
  'field-goal': 'FIELD GOAL', safety: 'SAFETY! +2',
  'extra-point': 'Extra point', 'two-point': 'Two-point!',
};

function fixtureTitle(state, fixture) {
  return fixture.stage === 'regular'
    ? `Giornata ${fixture.round} · ${fixtureLabel(state, fixture)}`
    : `${STAGE_LABELS[fixture.stage]} · ${fixtureLabel(state, fixture)}`;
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
    card.append(el('h3', null, state.phase === 'season-end' ? 'Stagione conclusa' : 'Nessuna tua partita in questo turno'));
    card.append(el('p', 'muted', state.phase === 'season-end'
      ? 'Controlla campione, classifica e box score in Lega. Quando sei pronto inizia la nuova stagione.'
      : 'Le altre squadre giocano in questo turno, oppure la tua partita è già stata registrata. Continua simula il resto e avanza.'));
    const row = el('div', 'action-row');
    row.append(continueButton(ctx));
    const league = el('a', 'button', 'Vai alla Lega');
    league.href = '#/lega';
    row.append(league);
    card.append(row);
    root.append(card);
    const last = [...state.schedule].filter((fixture) => fixture.played
      && (fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId)).at(-1);
    if (last?.boxScore) {
      root.append(el('h3', null, 'Ultimo box score'));
      root.append(renderBoxScore(
        teamById(state, last.homeId), teamById(state, last.awayId), fixtureBoxScore(last),
      ));
    }
    return;
  }

  const fixture = action.fixture;
  const home = teamById(state, fixture.homeId);
  const away = teamById(state, fixture.awayId);
  root.append(el('p', 'muted',
    `${fixtureTitle(state, fixture)}. La cronaca parte sempre a x1; durante la partita puoi variare tra x1, x2 e x3. ` +
    'Il risultato viene registrato solo a fine cronaca.'));

  const controls = el('form', 'card controls match-controls');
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
    <button type="submit" class="button primary match-play-button">Gioca partita</button>`;
  const speedInputs = [...controls.querySelectorAll('[name=speed]')];
  const setSpeed = (speed) => { for (const input of speedInputs) input.checked = Number(input.value) === speed; };
  setSpeed(1);
  controls.querySelector('[name=animations]').checked = state.settings.animations;
  root.append(controls);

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
  let currentSpeed = 1;
  let stepEvent = null;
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
  function showScore(score, quarter, clock) {
    scoreboard.replaceChildren(
      scoreTeam(home), el('strong', 'score-num', String(score[0])),
      el('span', 'muted', quarter ? (clock ? `${quarter}° quarto · ${clock}` : String(quarter)) : '—'),
      el('strong', 'score-num', String(score[1])), scoreTeam(away),
    );
  }
  showScore([0, 0], 1, '15:00');
  function restartTimer() {
    clearInterval(timer);
    timer = stepEvent ? setInterval(stepEvent, 900 / currentSpeed) : null;
    globalThis.__tankBowlMatchTimer = timer;
  }
  for (const input of speedInputs) input.addEventListener('change', () => {
    if (!input.checked) return;
    currentSpeed = Number(input.value);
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
    currentSpeed = 1;
    setSpeed(1);
    state.settings.animations = controls.querySelector('[name=animations]').checked;
    controls.querySelector('button[type=submit]').disabled = true;
    const result = simulateMatch(home, away, { seed: fixture.seed });
    boxScoreSlot.replaceChildren();
    afterSlot.replaceChildren();
    log.replaceChildren();
    showScore([0, 0], 1, '15:00');
    ctx.save();
    let index = 0;
    const step = () => {
      const item = result.events[index++];
      if (!item) {
        clearInterval(timer);
        timer = null;
        stepEvent = null;
        globalThis.__tankBowlMatchTimer = null;
        const winner = result.winnerId === home.id ? home : away;
        liveScore.textContent = `Partita finita: ${home.name} ${result.score[0]}, ${away.name} ${result.score[1]}. Vincono i ${winner.name}.`;
        recordFixtureResult(state, fixture, result);
        showScore(result.score, 'Fine', '');
        ctx.save();
        const boxScore = renderBoxScore(home, away, result);
        boxScoreSlot.replaceChildren(boxScore);
        // A fine partita il pulsante per completare la giornata
        // sostituisce "Gioca partita" nello stesso posto, in alto:
        // niente scroll fino in fondo per avanzare.
        const completeRow = el('div', 'action-row match-complete-row');
        const complete = continueButton(ctx);
        complete.classList.add('match-complete-button');
        const league = el('a', 'button', 'Classifica e calendario');
        league.href = '#/lega';
        completeRow.append(complete, league);
        controls.querySelector('.match-play-button')?.replaceWith(completeRow);
        afterSlot.replaceChildren();
        complete.focus({ preventScroll: false });
        return;
      }
      const row = el('li', item.scoring ? 'event scoring' : `event ${item.type}`,
        `${item.quarter}°Q ${item.clock} — ${item.text}`);
      log.prepend(row);
      showScore(item.score, item.quarter, item.clock);
      if (item.scoring) {
        celebrate(item.scoring, currentSpeed);
        liveScore.textContent = `${item.text} Punteggio ${home.name} ${item.score[0]}, ${away.name} ${item.score[1]}.`;
      }
    };
    stepEvent = step;
    restartTimer();
  });
}
