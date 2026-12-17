// Pulsante Continua condiviso: avanza solo quando l'utente è pronto.
// Non salta mai la sua partita: se è da giocare porta alla cronaca.
import { el } from './team-badge.js';
import { beginOffseason, continueSeason, nextAction, teamById } from '../../engine/season.js';
import { showChampionsModal } from './champions-modal.js';

export function continueButton(ctx, { primary = true } = {}) {
  const action = nextAction(ctx.state);
  const button = el('button', primary ? 'button primary continue-button' : 'button continue-button',
    action.type === 'user-match' ? `▶ ${action.label}` : `▶ Continua — ${action.label.replace(/^Continua: /, '')}`);
  button.type = 'button';
  button.addEventListener('click', () => {
    if (action.type === 'user-match') {
      const alreadyThere = location.hash === '#/partita';
      location.hash = '#/partita';
      if (alreadyThere) ctx.refresh?.();
      return;
    }
    // Finale CPU-CPU simulata con Continua: dopo l'avanzamento
    // mostriamo la stessa modale campioni coi colori della vincente.
    const cpuFinalPending = ctx.state.phase === 'final'
      && ctx.state.schedule?.some((fixture) => fixture.stage === 'final' && !fixture.played);
    if (action.type === 'new-season') {
      beginOffseason(ctx.state);
      ctx.save();
      location.hash = '#/mercato';
      ctx.refresh?.();
      return;
    }
    if (action.type === 'offseason') {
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
  });
  return button;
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
