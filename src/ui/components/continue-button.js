// Pulsanti Continua condivisi: avanzamento un giorno alla volta e
// salto intelligente al prossimo evento. Non saltano mai la partita
// dell'utente nel suo giorno: li portano alla cronaca.
import { el } from './team-badge.js';
import { beginOffseason, continueSeason, nextAction, teamById } from '../../engine/season.js';
import { showChampionsModal } from './champions-modal.js';

export function continueButton(ctx, { primary = true } = {}) {
  const action = nextAction(ctx.state);
  const wrap = el('span', 'continue-actions');
  const main = el('button', primary ? 'button primary continue-button' : 'button continue-button',
    action.type === 'user-match'
      ? `▶ ${action.label}`
      : action.type === 'offseason'
        ? `▶ ${action.advanceLabel}`
        : `▶ ${action.label}`);
  main.type = 'button';
  const run = (jump) => {
    if (action.type === 'user-match') {
      const alreadyThere = location.hash === '#/partita';
      location.hash = '#/partita';
      if (alreadyThere) ctx.refresh?.();
      return;
    }
    const cpuFinalPending = ctx.state.phase === 'final'
      && ctx.state.schedule?.some((fixture) => fixture.stage === 'final' && !fixture.played);
    if (action.type === 'new-season') {
      beginOffseason(ctx.state);
      ctx.save();
      location.hash = '#/mercato';
      ctx.refresh?.();
      return;
    }
    continueSeason(ctx.state, { jump });
    ctx.save();
    ctx.refresh?.();
    if (cpuFinalPending && ctx.state.playoffs?.championId) {
      showChampionsModal(teamById(ctx.state, ctx.state.playoffs.championId), {
        animations: ctx.state.settings?.animations !== false,
      });
    }
  };
  main.addEventListener('click', () => run(false));
  wrap.append(main);
  if (['advance-day', 'offseason'].includes(action.type)) {
    const jump = el('button', 'button continue-jump-button', '⏭ Vai al prossimo evento');
    jump.type = 'button';
    jump.setAttribute('aria-label', 'Vai al prossimo evento: partita, scadenza o revisione piano');
    jump.addEventListener('click', () => run(true));
    wrap.append(jump);
  }
  if (action.type === 'offseason') {
    const market = el('a', 'button', action.label);
    market.href = '#/mercato';
    wrap.append(market);
  }
  return wrap;
}

export function fixtureLabel(state, fixture) {
  const name = (id) => {
    const team = state.teams.find((candidate) => candidate.id === id);
    return team ? `${team.city} ${team.name}`.trim() : id;
  };
  return fixture.played
    ? `${name(fixture.homeId)} ${fixture.score[0]}–${fixture.score[1]} ${name(fixture.awayId)}`
    : `${name(fixture.homeId)} – ${name(fixture.awayId)}`;
}
