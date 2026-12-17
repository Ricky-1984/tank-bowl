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
  card.append(el('h3', null, 'Sintesi'));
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

function slotLabel(role, slot, count) {
  return count > 1 ? `${role} ${slot + 1}` : role;
}

function playerMetricsLabel(player) {
  return `valore effettivo ${effectiveOverall(player).toFixed(0)}, forma ${player.form}, ` +
    `morale ${player.morale}, condizione ${player.condition}` +
    (isAvailable(player) ? '' : `, infortunato per ${player.injuredWeeks} settimane`);
}

function formationPanel(ctx, team, locked, status, onFormationChange) {
  const wrap = el('div', 'management-panel');
  wrap.append(el('p', 'muted',
    'Tocca il pulsante ovale di uno slot, per esempio WR 1, e scegli il titolare dalla modale con tutti i giocatori del ruolo a confronto. ' +
    'Gli infortunati restano selezionabili come titolari nominali, ma in campo subentra la migliore riserva finché non rientrano.'));

  const slotButtons = [];
  let opener = null;

  const dialog = el('dialog', 'management-dialog formation-dialog');
  dialog.id = 'formation-player-dialog';
  dialog.setAttribute('aria-labelledby', 'formation-dialog-title');
  dialog.setAttribute('aria-describedby', 'formation-dialog-description');
  const dialogHeader = el('div', 'management-dialog-header');
  const dialogTitle = el('h3', null, 'Scegli titolare');
  dialogTitle.id = 'formation-dialog-title';
  const close = el('button', 'button', 'Chiudi');
  close.type = 'button';
  dialogHeader.append(dialogTitle, close);
  const dialogBody = el('div', 'management-dialog-body');
  const dialogDescription = el('p', 'muted',
    'Tocca un giocatore per metterlo titolare. Se è già titolare in un altro slot dello stesso ruolo, i due si scambiano di posto.');
  dialogDescription.id = 'formation-dialog-description';
  const columns = el('div', 'formation-player-columns');
  columns.setAttribute('aria-hidden', 'true');
  columns.append(
    el('span', null, 'Giocatore'),
    el('span', null, 'Eff.'),
    el('span', null, 'Forma'),
    el('span', null, 'Morale'),
    el('span', null, 'Cond.'),
  );
  const options = el('div', 'formation-player-options');
  options.setAttribute('role', 'group');
  dialogBody.append(dialogDescription, columns, options);
  dialog.append(dialogHeader, dialogBody);
  wrap.append(dialog);

  function renderSlotButton(entry) {
    const { button, role, slot, count } = entry;
    const player = team.roster.find((candidate) => candidate.id === team.depthChart[role][slot]);
    const label = slotLabel(role, slot, count);
    button.replaceChildren();
    if (!player) {
      button.append(el('span', 'formation-player-name', 'Nessun giocatore'));
      button.setAttribute('aria-label', `${label}: nessun titolare. Scegli il titolare`);
      return;
    }
    const name = el('span', 'formation-player-name',
      `${player.name}${isAvailable(player) ? '' : ` · 🤕 ${player.injuredWeeks} sett.`}`);
    const value = el('span', 'formation-player-value', `${effectiveOverall(player).toFixed(0)} eff.`);
    const chevron = el('span', 'formation-player-chevron', '›');
    chevron.setAttribute('aria-hidden', 'true');
    button.append(name, value, chevron);
    button.setAttribute('aria-label',
      `${label}: ${player.name}, ${playerMetricsLabel(player)}. Cambia titolare`);
  }

  function refreshSlotButtons(role) {
    for (const entry of slotButtons) {
      if (entry.role === role) renderSlotButton(entry);
    }
  }

  function openDialog(entry) {
    if (locked) return;
    opener = entry.button;
    const { role, slot, count } = entry;
    const label = slotLabel(role, slot, count);
    const currentId = team.depthChart[role][slot];
    dialogTitle.textContent = `Scegli titolare ${label}`;
    options.setAttribute('aria-label', `Giocatori ${ROLE_LABELS[role]} disponibili per lo slot ${label}`);
    options.replaceChildren();

    for (const player of sortedByRole(team, role)) {
      const current = player.id === currentId;
      const otherSlot = team.depthChart[role].indexOf(player.id);
      const option = el('button', `formation-player-option${current ? ' is-current' : ''}`);
      option.type = 'button';
      option.dataset.playerId = player.id;
      if (current) option.setAttribute('aria-current', 'true');

      const identity = el('span', 'formation-player-identity');
      const note = current
        ? '★ Titolare attuale'
        : otherSlot >= 0
          ? `Titolare ${slotLabel(role, otherSlot, count)} · tocchi e si scambiano`
          : 'Tocca per scegliere';
      identity.append(
        el('strong', null, `${player.name}${isAvailable(player) ? '' : ` · 🤕 inf. ${player.injuredWeeks} sett.`}`),
        el('small', null, note),
      );
      option.append(
        identity,
        el('span', 'formation-player-metric', effectiveOverall(player).toFixed(0)),
        el('span', 'formation-player-metric', String(player.form)),
        el('span', 'formation-player-metric', String(player.morale)),
        el('span', 'formation-player-metric', String(player.condition)),
      );
      option.setAttribute('aria-label', current
        ? `${player.name}, titolare attuale ${label}, ${playerMetricsLabel(player)}. Tocca per chiudere senza cambiare`
        : `Scegli ${player.name} come titolare ${label}, ${playerMetricsLabel(player)}` +
          (otherSlot >= 0 ? `. Ora è titolare ${slotLabel(role, otherSlot, count)}: i due si scambieranno di posto` : ''));

      option.addEventListener('click', () => {
        if (current) {
          status.textContent = `${player.name} resta il titolare ${label}.`;
          dialog.close();
          return;
        }
        if (!setStarter(team, role, slot, player.id)) {
          status.textContent = `Non è stato possibile scegliere ${player.name} per ${label}.`;
          return;
        }
        ctx.save();
        refreshSlotButtons(role);
        onFormationChange?.();
        status.textContent = `${player.name} è il nuovo titolare ${label}. Formazione salvata.`;
        dialog.close();
      });
      options.append(option);
    }

    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    const currentOption = options.querySelector('.is-current') ?? options.querySelector('button');
    (currentOption ?? close).focus();
  }

  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => opener?.focus());
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    const optionButtons = [...options.querySelectorAll('button:not([disabled])')];
    const activeIndex = optionButtons.indexOf(document.activeElement);
    if (activeIndex >= 0 && ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const nextIndex = event.key === 'Home' ? 0
        : event.key === 'End' ? optionButtons.length - 1
          : event.key === 'ArrowDown' || event.key === 'ArrowRight'
            ? Math.min(optionButtons.length - 1, activeIndex + 1)
            : Math.max(0, activeIndex - 1);
      optionButtons[nextIndex]?.focus();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [close, ...optionButtons];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  const unitPanels = Object.entries(SLOT_UNITS).map(([unit, roles]) => {
    const panel = el('div', 'formation-grid');
    for (const role of roles) {
      const count = STARTER_SLOTS.find(([slotRole]) => slotRole === role)[1];
      const card = el('section', 'card formation-card');
      card.append(el('h4', null, `${role} · ${ROLE_LABELS[role]} (${count})`));
      for (let slot = 0; slot < count; slot++) {
        const slotWrap = el('div', 'formation-slot');
        slotWrap.append(el('span', 'formation-slot-label', slotLabel(role, slot, count)));
        const button = el('button', 'formation-player-button');
        button.type = 'button';
        button.disabled = locked;
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-controls', dialog.id);
        const entry = { button, role, slot, count };
        slotButtons.push(entry);
        renderSlotButton(entry);
        button.addEventListener('click', () => openDialog(entry));
        slotWrap.append(button);
        card.append(slotWrap);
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
  const groupGrid = (groups) => {
    const grid = el('div', 'tactic-grid');
    for (const group of groups) grid.append(tacticGroup(ctx, team, group, locked, status));
    return grid;
  };
  wrap.append(renderTabs('Piano gara', [
    { label: 'Attacco', content: groupGrid(['offense']) },
    { label: 'Difesa', content: groupGrid(['defense']) },
    { label: 'Ritmo', content: groupGrid(['tempo', 'fourthDown']) },
  ], 'management-subtabs'));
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
  key.append(el('h4', null, 'Chiave e assenze'));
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
  const trainingLink = el('a', 'button', 'Allenamento');
  trainingLink.href = '#/allenamento';
  actions.append(auto, matchLink, trainingLink);
  let summary = summaryCard(team, opponent);
  const refreshSummary = () => {
    const nextSummary = summaryCard(team, opponent);
    summary.replaceWith(nextSummary);
    summary = nextSummary;
  };
  root.append(actions, status, summary);
  root.append(renderTabs('Tattiche', [
    { label: 'Formazione', content: formationPanel(ctx, team, locked, status, refreshSummary) },
    { label: 'Piano gara', content: planPanel(ctx, team, locked, status) },
    { label: 'Avversaria', content: opponentPanel(ctx, opponent) },
  ], 'management-tabs'));
}
