import { el, teamBadge } from '../components/team-badge.js';
import { simulateMatch, applyPlayerMatchStats } from '../../engine/match-engine.js';
import { renderBoxScore } from '../components/box-score.js';
import { userTeam } from '../../state/game-state.js';

const SCORING_LABEL = {
  touchdown: 'TOUCHDOWN!', 'pick-six': 'PICK-SIX!', 'fumble-return': 'FUMBLE RETURN TD!',
  'field-goal': 'FIELD GOAL', safety: 'SAFETY! +2',
  'extra-point': 'Extra point', 'two-point': 'Two-point!',
};

export function renderMatch(root, ctx) {
  const home = userTeam(ctx.state);
  root.append(el('h2', null, 'Partita di prova'));
  root.append(el('p', 'muted', 'Motore fase 1: la partita parte sempre a x1. Durante la cronaca puoi cambiare velocità tra x1, x2 e x3.'));

  const controls = el('form', 'card controls');
  controls.innerHTML = `
    <label>Avversario
      <select name="opponent"></select>
    </label>
    <fieldset class="speed-field">
      <legend>Velocità cronaca</legend>
      <div class="chip-group" aria-label="Scegli la velocità della cronaca">
        <label class="chip chip-radio"><input type="radio" name="speed" value="1" checked><span>x1</span></label>
        <label class="chip chip-radio"><input type="radio" name="speed" value="2"><span>x2</span></label>
        <label class="chip chip-radio"><input type="radio" name="speed" value="3"><span>x3</span></label>
      </div>
    </fieldset>
    <label class="check"><input type="checkbox" name="animations"> Animazioni punti</label>
    <button type="submit" class="button primary">Gioca partita</button>`;
  const opponentSelect = controls.querySelector('[name=opponent]');
  for (const team of ctx.state.teams.filter((t) => !t.isUser)) {
    const option = el('option', null, `${team.city} ${team.name}`);
    option.value = team.id;
    opponentSelect.append(option);
  }
  const speedInputs = [...controls.querySelectorAll('[name=speed]')];
  const setSpeed = (speed) => { for (const input of speedInputs) input.checked = Number(input.value) === speed; };
  setSpeed(1); // Ogni partita parte a x1, nessuna preferenza salvata.
  controls.querySelector('[name=animations]').checked = ctx.state.settings.animations;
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
  root.append(scoreboard, banner, liveScore, boxScoreSlot, log);

  let timer = null;
  let currentSpeed = 1;
  let stepEvent = null;
  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function restartTimer() {
    clearInterval(timer);
    timer = stepEvent ? setInterval(stepEvent, 900 / currentSpeed) : null;
  }

  // La velocità si può cambiare solo per la cronaca in corso: al via si riparte da x1.
  for (const input of speedInputs) input.addEventListener('change', () => {
    if (!input.checked) return;
    currentSpeed = Number(input.value);
    if (stepEvent) restartTimer();
  });

  function showScore(away, score, quarter, clock) {
    scoreboard.replaceChildren(
      teamBadge(home), el('strong', 'score-num', String(score[0])),
      el('span', 'muted', quarter ? `${quarter}° quarto · ${clock}` : '—'),
      el('strong', 'score-num', String(score[1])), teamBadge(away),
    );
  }

  function celebrate(scoring, speed) {
    if (!scoring || !controls.querySelector('[name=animations]').checked) return;
    banner.hidden = false;
    banner.textContent = `${SCORING_LABEL[scoring.kind] ?? 'PUNTI!'} ${scoring.teamName}`;
    banner.style.setProperty('--team-color', scoring.color);
    banner.style.setProperty('--team-accent', scoring.accent);
    banner.classList.remove('celebrate', 'celebrate-fast', 'celebrate-static');
    void banner.offsetWidth; // riavvia l'animazione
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
    clearInterval(timer);
    timer = null;
    stepEvent = null;
    currentSpeed = 1;
    setSpeed(1); // Partenza sempre a x1, anche se prima era x2/x3.
    const away = ctx.state.teams.find((t) => t.id === opponentSelect.value);
    ctx.state.settings.animations = controls.querySelector('[name=animations]').checked;
    const seed = `prova-${Date.now()}`;
    const result = simulateMatch(home, away, { seed });
    ctx.state.lastMatch = { seed, homeId: home.id, awayId: away.id, score: result.score };
    boxScoreSlot.replaceChildren();
    ctx.save();
    log.replaceChildren();
    showScore(away, [0, 0], 1, '15:00');

    let index = 0;
    const step = () => {
      const item = result.events[index++];
      if (!item) {
        clearInterval(timer);
        timer = null;
        stepEvent = null;
        const winner = result.winnerId === home.id ? home : away;
        liveScore.textContent = `Partita finita: ${home.name} ${result.score[0]}, ${away.name} ${result.score[1]}. Vincono i ${winner.name}.`;
        // A fine cronaca: prestazioni accumulate in stagione e scheda
        // riassuntiva squadre/giocatori sopra la cronaca.
        applyPlayerMatchStats(ctx.state.teams, result);
        ctx.state.lastMatch = { seed, homeId: home.id, awayId: away.id, score: result.score, stats: result.stats, playerStats: result.playerStats };
        ctx.save();
        const boxScore = renderBoxScore(home, away, result);
        boxScoreSlot.replaceChildren(boxScore);
        boxScore.querySelector('#box-score-title')?.focus({ preventScroll: false });
        return;
      }
      const row = el('li', item.scoring ? 'event scoring' : `event ${item.type}`,
        `${item.quarter}°Q ${item.clock} — ${item.text}`);
      log.prepend(row);
      showScore(away, item.score, item.quarter, item.clock);
      if (item.scoring) {
        celebrate(item.scoring, currentSpeed);
        liveScore.textContent = `${item.text} Punteggio ${home.name} ${item.score[0]}, ${away.name} ${item.score[1]}.`;
      }
    };
    stepEvent = step;
    restartTimer();
  });
}
