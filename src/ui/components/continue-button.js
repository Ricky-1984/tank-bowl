// Unico pulsante Continua, nell'header: avanza di un giorno alla
// volta. Niente salto al prossimo evento e niente copie nelle pagine.
// Nel giorno della partita dell'utente non salta la gara: porta alla
// pagina Partita. A stagione conclusa apre l'offseason.
import { beginOffseason, continueSeason, nextAction, teamById } from '../../engine/season.js';
import { showChampionsModal } from './champions-modal.js';

export function continueDescription(state) {
  const action = nextAction(state);
  if (action.type === 'user-match') return `Continua: ${action.label}`;
  if (action.type === 'new-season') return `Continua: ${action.label}`;
  if (action.type === 'offseason') return `Continua: ${action.advanceLabel}`;
  return `Continua: ${action.label}`;
}

export function runContinue(ctx) {
  const action = nextAction(ctx.state);
  if (action.type === 'user-match') {
    if (location.hash !== '#/partita') location.hash = '#/partita';
    else document.querySelector('.match-play-button:not([disabled])')?.focus();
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
  continueSeason(ctx.state);
  ctx.save();
  ctx.refresh?.();
  if (cpuFinalPending && ctx.state.playoffs?.championId) {
    showChampionsModal(teamById(ctx.state, ctx.state.playoffs.championId), {
      animations: ctx.state.settings?.animations !== false,
    });
  }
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
