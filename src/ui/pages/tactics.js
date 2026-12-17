// Pagina Tattiche: formazione, piano gara e scouting avversaria in
// tab, azioni in alto e card affiancate su desktop per ridurre lo
// scrolling. Ogni scelta si salva subito, senza ricaricare la pagina.
import { el, teamBadge } from '../components/team-badge.js';
import { renderTabs } from '../components/tabs.js';
import { userTeam } from '../../state/game-state.js';
import { nextAction, teamById } from '../../engine/season.js';
import { teamRatings } from '../../engine/team-generator.js';
import {
  SLOT_UNITS, STARTER_SLOTS, TACTIC_OPTIONS, autoDepthChart,
  effectiveOverall, ensureManagement, injuredPlayers, isAvailable,
  managementSummary, setStarter, setTactic, sortedByRole,
} from '../../engine/management.js';
import { ROLE_LABELS } from './roster.js';

const UNIT_LABELS = { attacco: 'Attacco', difesa: 'Difesa', speciali: 'Speciali' };
const GROUP_LABELS = {
  offense: 'Identità offensiva', defense: 'Identità difensiva',
  tempo: 'Tempo di gioco', fourthDown: 'Quarto down e conversioni',
};

function ratingLine(label, value) {
  const row = el('div', 'management-metric');
  row.append(el('span', null, label), el('strong', null, value.toFixed(1)));
  return row;
}

function summaryCard(team, opponent) {
  const card = el('section', 'card management-summary');
  card.append(el('h3', null, 'Sintesi in alto'));
  const ratings = teamRatings(team);
  const summary = managementSummary(team);
  const grid = el('div', 'management-metrics');
  grid.append(
    ratingLine('Passaggio', ratings.passOffense),
    ratingLine('Corsa', ratings.runOffense),
    ratingLine('Difesa passaggio', ratings.passDefense),
    ratingLine('Difesa corsa', ratings.runDefense),
    ratingLine('Morale medio', summary.morale),
    ratingLine('Condizione titolari', summary.condition),
  );
  card.append(grid);
  card.append(el('p', summary.injured.length ? 'management-warning' : 'muted',
    summary.injured.length
      ? `🤕 ${summary.injured.length} infortunati: ${summary.injured.slice(0, 3).map((p) => `${p.name} (${p.injuredWeeks} sett.)`).join(', ')}. In campo entra la migliore riserva disponibile.`
      : '✅ Nessun infortunato: formazione al completo.'));
  if (opponent) {
    const opp = teamRatings(opponent);
    card.append(el('p', null,
      `Prossima avversaria: ${opponent.city} ${opponent.name} · passaggio ${opp.passOffense.toFixed(1)}, corsa ${opp.runOffense.toFixed(1)}, difesa ${((opp.passDefense + opp.runDefense) / 2).toFixed(1)}.`));
  }
  return card;
}

function formationPanel(root, ctx, team, locked, status) {
  const wrap = el('div', 'management-panel');
  wrap.append(el('p', 'muted',
    'Scegli i titolari per ruolo. Tra parentesi valore effettivo con forma, morale e condizione. ' +
    'Gli infortunati restano selezionabili come titolari nominali, ma in campo subentra la migliore riserva finché non rientrano.'));
  const unitPanels = Object.entries(SLOT_UNITS).map(([unit, roles]) => {
    const panel = el('div', 'formation-grid');
    for (const role of roles) {
      const count = STARTER_SLOTS.find(([slotRole]) => slotRole === role)[1];
      const card = el('section', 'card formation-card');
      card.append(el('h4', null, `${role} · ${ROLE_LABELS[role]} (${count})`));
      for (let slot = 0; slot < count; slot++) {
        const label = el('label', 'formation-slot');
        const labelText = el('span', null, count > 1 ? `${role} ${slot + 1}` : role);
        const select = el('select');
        select.disabled = locked;
        select.setAttribute('aria-label', `Titolare ${role}${count > 1 ? ` numero ${slot + 1}` : ''}`);
        const currentId = team.depthChart[role][slot];
        for (const player of sortedByRole(team, role)) {
          const option = el('option', null,
            `${player.name} · ${effectiveOverall(player).toFixed(0)} eff. · forma ${player.form} · morale ${player.morale}${isAvailable(player) ? '' : ` · 🤕 ${player.injuredWeeks} sett.`}`);
          option.value = player.id;
          option.selected = player.id === currentId;
          select.append(option);
        }
        select.addEventListener('change', () => {
          if (!setStarter(team, role, slot, select.value)) return;
          ctx.save();
          const player = team.roster.find((candidate) => candidate.id === select.value);
          status.textContent = `${player.name} è il nuovo titolare ${role}${count > 1 ? ` ${slot + 1}` : ''}. Formazione salvata.`;
          // Ridisegna solo la pagina: niente scroll a sorpresa oltre
          // al riposizionamento standard del routing.
          ctx.refresh?.();
        });
        label.append(labelText, select);
        card.append(label);
      }
      panel.append(card);
    }
    return { label: UNIT_LABELS[unit], content: panel };
  });
  wrap.append(renderTabs('Reparti formazione', unitPanels, 'management-subtabs'));
  return wrap;
}

function tacticGroup(ctx, team, group, locked, status) {
  const fieldset = el('fieldset', 'card tactic-card');
  fieldset.append(el('legend', null, GROUP_LABELS[group]));
  const options = el('div', 'tactic-options');
  for (const option of TACTIC_OPTIONS[group]) {
    const label = el('label', 'tactic-option');
    const input = el('input');
    input.type = 'radio';
    input.name = `tactic-${group}`;
    input.value = option.id;
    input.checked = team.tactics[group] === option.id;
    input.disabled = locked;
    input.addEventListener('change', () => {
      if (!input.checked || !setTactic(team, group, option.id)) return;
      ctx.save();
      status.textContent = `${GROUP_LABELS[group]}: ${option.label}. Piano gara salvato e attivo dalla prossima partita.`;
    });
    const text = el('span');
    text.append(el('strong', null, option.label), el('small', null, option.description));
    label.append(input, text);
    options.append(label);
  }
  fieldset.append(options);
  return fieldset;
}

function planPanel(ctx, team, locked, status) {
  const wrap = el('div', 'management-panel');
  wrap.append(el('p', 'muted',
    'Le scelte influenzano davvero percentuali passaggio/corsa, ritmo, sack, turnover, giocate lunghe e quarto down. ' +
    'Nessuna è sempre migliore: dipende da rosa e avversaria.'));
  const grid = el('div', 'tactic-grid');
  for (const group of Object.keys(GROUP_LABELS)) grid.append(tacticGroup(ctx, team, group, locked, status));
  wrap.append(grid);
  return wrap;
}

function opponentPanel(ctx, opponent) {
  const wrap = el('div', 'management-panel');
  if (!opponent) {
    wrap.append(el('p', 'muted', 'Nessuna prossima avversaria in questo turno: bye, stagione finita o partita già registrata.'));
    return wrap;
  }
  const ratings = teamRatings(opponent);
  const summary = managementSummary(opponent);
  const grid = el('div', 'management-grid');
  const card = el('section', 'card');
  card.append(el('h4', null, 'Avversaria'), teamBadge(opponent));
  const metrics = el('div', 'management-metrics opponent-metrics');
  metrics.append(
    ratingLine('Passaggio', ratings.passOffense),
    ratingLine('Corsa', ratings.runOffense),
    ratingLine('Difesa passaggio', ratings.passDefense),
    ratingLine('Difesa corsa', ratings.runDefense),
    ratingLine('Morale medio', summary.morale),
    ratingLine('Condizione titolari', summary.condition),
  );
  card.append(metrics);
  const tacticLabels = Object.entries(GROUP_LABELS).map(([group, label]) => {
    const option = TACTIC_OPTIONS[group].find((item) => item.id === opponent.tactics[group]);
    return `${label}: ${option?.label ?? opponent.tactics[group]}`;
  });
  card.append(el('p', null, tacticLabels.join(' · ')));
  const rosterLink = el('a', 'button', 'Vedi rosa avversaria');
  rosterLink.href = `#/squadra/${encodeURIComponent(opponent.id)}`;
  card.append(rosterLink);
  grid.append(card);

  const key = el('section', 'card');
  key.append(el('h4', null, 'Giocatori chiave e assenze'));
  const keyPlayers = [...opponent.roster]
    .filter(isAvailable)
    .sort((a, b) => effectiveOverall(b) - effectiveOverall(a))
    .slice(0, 5);
  const list = el('ul', 'compact-list');
  for (const player of keyPlayers) {
    const item = el('li');
    const link = el('a', null, `${player.name} · ${player.role} · ${effectiveOverall(player).toFixed(0)} eff.`);
    link.href = `#/giocatore/${encodeURIComponent(player.id)}`;
    item.append(link);
    list.append(item);
  }
  key.append(list);
  const injured = injuredPlayers(opponent);
  key.append(el('p', injured.length ? 'management-warning' : 'muted',
    injured.length
      ? `Assenti: ${injured.map((p) => `${p.name} (${p.role}, ${p.injuredWeeks} sett.)`).join(', ')}.`
      : 'Nessuna assenza per infortunio.'));
  grid.append(key);
  wrap.append(grid);
  return wrap;
}

export function renderTactics(root, ctx) {
  ensureManagement(ctx.state);
  const team = userTeam(ctx.state);
  const action = nextAction(ctx.state);
  const fixture = action.fixture ?? null;
  const opponent = fixture
    ? teamById(ctx.state, fixture.homeId === team.id ? fixture.awayId : fixture.homeId)
    : null;
  const locked = Boolean(ctx.state.liveMatch && !fixture?.played);
  root.append(el('h2', null, 'Tattiche'));
  const status = el('p', 'management-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.textContent = locked
    ? 'Partita già iniziata e in pausa: formazione e piano gara sono bloccati fino alla fine, così la cronaca non cambia a metà.'
    : 'Modifiche salvate subito e attive dalla prossima partita.';
  const actions = el('div', 'action-row management-actions');
  const auto = el('button', 'button primary', 'Formazione automatica');
  auto.type = 'button';
  auto.disabled = locked;
  auto.addEventListener('click', () => {
    autoDepthChart(team);
    ctx.save();
    ctx.refresh?.();
  });
  const matchLink = el('a', 'button', fixture ? 'Vai alla partita' : 'Vai alla Home');
  matchLink.href = fixture ? '#/partita' : '#/home';
  const trainingLink = el('a', 'button', 'Allenamento e staff');
  trainingLink.href = '#/allenamento';
  actions.append(auto, matchLink, trainingLink);
  root.append(actions, status, summaryCard(team, opponent));
  root.append(renderTabs('Tattiche', [
    { label: 'Formazione', content: formationPanel(root, ctx, team, locked, status) },
    { label: 'Piano gara', content: planPanel(ctx, team, locked, status) },
    { label: 'Avversaria', content: opponentPanel(ctx, opponent) },
  ], 'management-tabs'));
}
