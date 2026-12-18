// Pagina Allenamento: settimana, staff e stato squadra in tab.
// Liste lunghe solo in modale, card affiancate su desktop, azioni in
// alto: niente scroll infinito per le scelte frequenti.
import { el } from '../components/team-badge.js';
import { renderTabs } from '../components/tabs.js';
import { userTeam } from '../../state/game-state.js';
import {
  PERSONALITY_EFFECTS, SESSION_TYPES, STAFF_ROLES,
  TRAINING_INTENSITIES, TRAINING_TEMPLATES, TRAINING_UNITS,
  trainingFocusDescription, trainingFocusLabel, trainingFocusOptions,
  applyTrainingTemplate, approveTrainingPlan, ensureManagement, hireStaff,
  injuredPlayers, injuryLabel, managementSummary, staffCandidates,
  updateTrainingSession,
} from '../../engine/management.js';
import { formatDate, formatDateShort } from '../../engine/calendar.js';
import { nextFixtureForTeam } from '../../engine/season.js';
import { formatMoney, staffSalary } from '../../engine/finances.js';

function metric(label, value) {
  const row = el('div', 'management-metric');
  row.append(el('span', null, label), el('strong', null, String(value)));
  return row;
}

function optionGroup({ legend, name, options, current, locked, onChange }) {
  const fieldset = el('fieldset', 'card tactic-card');
  fieldset.append(el('legend', null, legend));
  const wrap = el('div', 'tactic-options');
  for (const option of options) {
    const label = el('label', 'tactic-option');
    const input = el('input');
    input.type = 'radio';
    input.name = name;
    input.value = option.id;
    input.checked = current === option.id;
    input.disabled = locked;
    input.addEventListener('change', () => { if (input.checked) onChange(option); });
    const text = el('span');
    text.append(el('strong', null, option.label), el('small', null, option.description));
    label.append(input, text);
    wrap.append(label);
  }
  fieldset.append(wrap);
  return fieldset;
}

function summaryCard(ctx, team) {
  const summary = managementSummary(team);
  const card = el('section', 'card management-summary');
  card.append(el('h3', null, 'Stato'));
  const grid = el('div', 'management-metrics');
  grid.append(
    metric('Morale medio', summary.morale),
    metric('Condizione titolari', summary.condition),
    metric('Valore titolari', summary.starterRating.toFixed(1)),
    metric('Infortunati', summary.injured.length),
    metric('Scontenti', summary.unhappy.length),
    metric('Leader in campo', summary.leaders.length),
  );
  card.append(grid);
  const report = ctx.state.management?.lastWeeklyReport?.user;
  card.append(el('p', 'muted', report
    ? `Ultima settimana: ${report.focus}, ${report.recovered} rientri, ${report.grown} crescite overall.`
    : 'Il rapporto gestione arriva in inbox alla chiusura del martedì.'));
  if (summary.injured.length) {
    card.append(el('p', 'management-warning',
      `🤕 Assenze: ${summary.injured.slice(0, 4).map((p) => `${p.name} (${injuryLabel(p)})`).join(', ')}${summary.injured.length > 4 ? '…' : ''}`));
  }
  return card;
}

function trainingPanel(ctx, team, locked, status) {
  const wrap = el('div', 'management-panel training-plan-panel');
  const plan = team.trainingPlan;
  wrap.append(el('p', 'muted',
    'Lo staff prepara il piano della settimana di gara; il giorno dopo la partita puoi rivederlo. '
    + 'Ogni reparto ha solo i suoi argomenti: Attacco Passaggio, Corsa, Protezione QB o Red zone; '
    + 'Difesa Copertura, Anti-corsa, Blitz o Placcaggi; Speciali Calci, Punt o Ritorni. '
    + 'L’intensità si sceglie a parte. Se non tocchi nulla, vale il piano dello staff.'));
  if (!plan?.sessions?.length) {
    wrap.append(el('p', null, 'Nessun piano attivo: avanza di un giorno e lo staff lo prepara.'));
    return wrap;
  }
  const header = el('section', 'card training-plan-header');
  header.append(el('h4', null, `Piano di ${plan.preparedBy} · qualità staff ${plan.staffQuality}/5`));
  header.append(el('p', null, plan.summary));
  header.append(el('p', 'muted',
    `${plan.reviewed ? 'Piano rivisto/approvato.' : 'Da rivedere: approva o correggi i singoli giorni.'} `
    + `Partita: ${formatDate(plan.matchDate)}.`));
  const actions = el('div', 'action-row');
  const approve = el('button', 'button primary', 'Approva piano');
  approve.type = 'button';
  approve.disabled = locked || plan.reviewed;
  approve.addEventListener('click', () => {
    approveTrainingPlan(team);
    ctx.save();
    status.textContent = 'Piano allenamenti approvato.';
    ctx.refresh?.();
  });
  actions.append(approve);
  for (const template of TRAINING_TEMPLATES.filter((item) => item.id !== 'staff')) {
    const button = el('button', 'button', template.label);
    button.type = 'button';
    button.disabled = locked;
    button.addEventListener('click', () => {
      applyTrainingTemplate(ctx.state, team, template.id,
        nextFixtureForTeam(ctx.state, team.id));
      ctx.save();
      status.textContent = `Modello applicato: ${template.label}.`;
      ctx.refresh?.();
    });
    actions.append(button);
  }
  header.append(actions);
  wrap.append(header);

  const tableWrap = el('div', 'table-wrap training-plan-wrap');
  tableWrap.tabIndex = 0;
  tableWrap.setAttribute('role', 'region');
  tableWrap.setAttribute('aria-label', 'Piano allenamenti giornaliero per reparto');
  const table = el('table', 'data-table training-plan-table');
  table.append(el('caption', null, 'Sedute per giorno e reparto'));
  const thead = el('thead');
  const headRow = el('tr');
  for (const label of ['Giorno', 'Tipo', 'Attacco', 'Difesa', 'Speciali', 'Nota staff']) {
    const th = el('th', null, label);
    th.scope = 'col';
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = el('tbody');
  const today = ctx.state.calendar?.date;
  for (const session of plan.sessions) {
    const row = el('tr', session.date === today ? 'training-today' : session.applied ? 'training-applied' : null);
    const dayCell = el('th', null, formatDateShort(session.date));
    dayCell.scope = 'row';
    row.append(dayCell);
    const typeCell = el('td');
    const typeSelect = document.createElement('select');
    typeSelect.setAttribute('aria-label', `Tipo seduta ${formatDateShort(session.date)}`);
    for (const type of SESSION_TYPES) {
      const option = el('option', null, type.label);
      option.value = type.id;
      typeSelect.append(option);
    }
    typeSelect.value = session.type;
    typeSelect.disabled = locked || session.applied;
    typeSelect.addEventListener('change', () => {
      const result = updateTrainingSession(team, session.date, 'offense',
        { type: typeSelect.value }, today);
      status.textContent = result.ok ? 'Seduta aggiornata.' : result.reason;
      if (result.ok) { ctx.save(); ctx.refresh?.(); }
    });
    typeCell.append(typeSelect);
    row.append(typeCell);
    for (const unit of TRAINING_UNITS) {
      const cell = el('td');
      const focusSelect = document.createElement('select');
      focusSelect.setAttribute('aria-label', `Argomento ${unit.label} ${formatDateShort(session.date)}`);
      for (const focus of trainingFocusOptions(unit.id)) {
        const option = el('option', null, focus.label);
        option.value = focus.id;
        focusSelect.append(option);
      }
      focusSelect.value = session.units[unit.id].focus;
      focusSelect.disabled = locked || session.applied || session.type !== 'training';
      const focusEffect = el('small', 'training-focus-effect',
        trainingFocusDescription(unit.id, session.units[unit.id].focus));
      focusSelect.title = focusEffect.textContent;
      focusSelect.addEventListener('change', () => {
        const result = updateTrainingSession(team, session.date, unit.id,
          { focus: focusSelect.value }, today);
        if (result.ok) {
          focusEffect.textContent = trainingFocusDescription(unit.id, focusSelect.value);
          focusSelect.title = focusEffect.textContent;
          status.textContent = `${unit.label}: ${trainingFocusLabel(unit.id, focusSelect.value)}. ${focusEffect.textContent}`;
          ctx.save();
        } else {
          status.textContent = result.reason;
          ctx.refresh?.();
        }
      });
      const intensitySelect = document.createElement('select');
      intensitySelect.setAttribute('aria-label', `Intensità ${unit.label} ${formatDateShort(session.date)}`);
      for (const intensity of TRAINING_INTENSITIES) {
        const option = el('option', null, intensity.label);
        option.value = intensity.id;
        intensitySelect.append(option);
      }
      intensitySelect.value = session.units[unit.id].intensity;
      intensitySelect.disabled = locked || session.applied || session.type !== 'training';
      intensitySelect.addEventListener('change', () => {
        const result = updateTrainingSession(team, session.date, unit.id,
          { intensity: intensitySelect.value }, today);
        status.textContent = result.ok ? `${unit.label}: intensità aggiornata.` : result.reason;
        if (result.ok) ctx.save();
        else ctx.refresh?.();
      });
      const stack = el('div', 'training-unit-stack');
      stack.append(focusSelect, focusEffect, intensitySelect);
      cell.append(stack);
      row.append(cell);
    }
    row.append(el('td', 'muted', session.applied ? `Svolta · ${session.note}` : session.note));
    tbody.append(row);
  }
  table.append(thead, tbody);
  tableWrap.append(table);
  wrap.append(tableWrap);
  return wrap;
}

function staffDialog(ctx, team, role, locked, status) {
  const dialog = el('dialog', 'management-dialog');
  dialog.setAttribute('aria-labelledby', `staff-dialog-${role.id}`);
  const header = el('div', 'management-dialog-header');
  const title = el('h3', null, `Candidati: ${role.label}`);
  title.id = `staff-dialog-${role.id}`;
  const close = el('button', 'button', 'Chiudi');
  close.type = 'button';
  header.append(title, close);
  const body = el('div', 'management-dialog-body');
  body.append(el('p', 'muted',
    'Un solo cambio staff a settimana. Lo stipendio secondo livello e ruolo è addebitato a rate settimanali in Finanze.'));
  const list = el('div', 'staff-candidates');
  const changeKey = `${ctx.state.season}-${ctx.state.phase}-${ctx.state.week}`;
  const alreadyChanged = ctx.state.management?.lastStaffChangeKey === changeKey;
  for (const candidate of staffCandidates(ctx.state, role.id)) {
    const card = el('section', 'card staff-candidate');
    card.append(
      el('h4', null, candidate.name),
      el('p', null, `Livello ${candidate.level}/5 · ${'★'.repeat(candidate.level)}${'☆'.repeat(5 - candidate.level)} · ${candidate.age} anni · ${formatMoney(staffSalary(candidate, role.id))}/anno`),
      el('p', 'muted', role.effect),
    );
    const hire = el('button', 'button primary', alreadyChanged ? 'Cambio già usato questa settimana' : `Assumi ${candidate.name}`);
    hire.type = 'button';
    hire.disabled = locked || alreadyChanged;
    hire.addEventListener('click', () => {
      if (!hireStaff(ctx.state, team, role.id, candidate)) {
        status.textContent = 'Cambio staff non riuscito: forse hai già cambiato staff questa settimana.';
        return;
      }
      ctx.save();
      dialog.close();
      status.textContent = `${candidate.name} è il nuovo ${role.label.toLowerCase()} (livello ${candidate.level}/5).`;
      ctx.refresh?.();
    });
    card.append(hire);
    list.append(card);
  }
  body.append(list);
  dialog.append(header, body);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
  });
  return dialog;
}

function staffPanel(ctx, team, locked, status) {
  const wrap = el('div', 'management-panel');
  wrap.append(el('p', 'muted',
    'Livelli 1–5 con effetti piccoli ma reali su rating, morale, crescita, stima potenziale e recuperi. ' +
    'I candidati cambiano ogni martedì; un solo cambio a settimana.'));
  const grid = el('div', 'staff-grid');
  for (const role of STAFF_ROLES) {
    const member = team.staff[role.id];
    const card = el('section', 'card staff-card');
    card.append(
      el('h4', null, `${role.icon} ${role.label}`),
      el('p', 'staff-name', member.name),
      el('p', null, `Livello ${member.level}/5 · ${'★'.repeat(member.level)}${'☆'.repeat(5 - member.level)} · ${member.age} anni · ${formatMoney(staffSalary(member, role.id))}/anno`),
      el('p', 'muted', role.effect),
    );
    const button = el('button', 'button', 'Vedi candidati');
    button.type = 'button';
    button.disabled = locked;
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-label', `Vedi candidati per ${role.label}`);
    const dialog = staffDialog(ctx, team, role, locked, status);
    button.addEventListener('click', () => {
      dialog.showModal();
      dialog.querySelector('button')?.focus();
    });
    dialog.addEventListener('close', () => button.focus());
    card.append(button, dialog);
    grid.append(card);
  }
  wrap.append(grid);
  return wrap;
}

function playerListDialog(titleText, players, emptyText) {
  const dialog = el('dialog', 'management-dialog');
  const header = el('div', 'management-dialog-header');
  const title = el('h3', null, titleText);
  const close = el('button', 'button', 'Chiudi');
  close.type = 'button';
  header.append(title, close);
  const body = el('div', 'management-dialog-body');
  if (!players.length) body.append(el('p', 'muted', emptyText));
  const list = el('ul', 'compact-list management-player-list');
  for (const player of players) {
    const item = el('li');
    const link = el('a', null,
      `${player.name} · ${player.role} · overall ${player.overall} · morale ${player.morale} · forma ${player.form} · condizione ${player.condition}${player.injuryDays ? ` · 🤕 ${player.injuryLabel ?? 'infortunio'} (${injuryLabel(player)})` : ''} · ${player.personality}`);
    link.href = `#/giocatore/${encodeURIComponent(player.id)}`;
    item.append(link);
    if (player.moraleReason) item.append(el('small', 'muted', ` — ${player.moraleReason}`));
    list.append(item);
  }
  body.append(list);
  dialog.append(header, body);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
  });
  return dialog;
}

function squadCard(titleText, players, emptyText, dialogTitle) {
  const card = el('section', 'card');
  card.append(el('h4', null, titleText));
  if (!players.length) card.append(el('p', 'muted', emptyText));
  const list = el('ul', 'compact-list');
  for (const player of players.slice(0, 5)) {
    const item = el('li');
    const link = el('a', null,
      `${player.name} · ${player.role}${player.injuryDays ? ` · 🤕 ${injuryLabel(player)}` : ` · morale ${player.morale}`}`);
    link.href = `#/giocatore/${encodeURIComponent(player.id)}`;
    item.append(link);
    list.append(item);
  }
  card.append(list);
  if (players.length > 5) {
    const button = el('button', 'button', `Visualizza tutti (${players.length})`);
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'dialog');
    const dialog = playerListDialog(dialogTitle, players, emptyText);
    button.addEventListener('click', () => {
      dialog.showModal();
      dialog.querySelector('button')?.focus();
    });
    dialog.addEventListener('close', () => button.focus());
    card.append(button, dialog);
  }
  return card;
}

function squadPanel(team) {
  const wrap = el('div', 'management-panel');
  const summary = managementSummary(team);
  const grid = el('div', 'management-grid');
  grid.append(
    squadCard('🤕 Infortunati', summary.injured, 'Nessun infortunato.', 'Tutti gli infortunati'),
    squadCard('😟 Morale basso', summary.unhappy, 'Nessuno sotto morale 45.', 'Giocatori scontenti'),
    squadCard('🧭 Leader in campo', summary.leaders, 'Nessun Leader/Uomo spogliatoio tra i titolari.', 'Leader in campo'),
  );
  const personalities = el('section', 'card');
  personalities.append(el('h4', null, 'Personalità'));
  const list = el('dl', 'personality-list');
  for (const [name, effect] of Object.entries(PERSONALITY_EFFECTS)) {
    const row = el('div');
    row.append(el('dt', null, name), el('dd', null, effect));
    list.append(row);
  }
  personalities.append(list);
  wrap.append(renderTabs('Squadra', [
    { label: 'Stato', content: grid },
    { label: 'Personalità', content: personalities },
  ], 'management-subtabs'));
  return wrap;
}

export function renderTraining(root, ctx) {
  ensureManagement(ctx.state);
  const team = userTeam(ctx.state);
  const locked = Boolean(ctx.state.liveMatch);
  root.append(el('h2', null, 'Allenamento'));
  const status = el('p', 'management-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.textContent = locked
    ? 'Partita in pausa: allenamento e staff sono bloccati fino alla fine della cronaca.'
    : 'Piano staff salvato subito; ogni seduta si applica avanzando al giorno dopo.';
  const actions = el('div', 'action-row management-actions');
  const tactics = el('a', 'button primary', 'Tattiche');
  tactics.href = '#/tattiche';
  const roster = el('a', 'button', 'Rosa');
  roster.href = '#/rosa';
  const home = el('a', 'button', 'Home e Continua');
  home.href = '#/home';
  actions.append(tactics, roster, home);
  root.append(actions, status, summaryCard(ctx, team));
  root.append(renderTabs('Allenamento', [
    { label: 'Settimana', content: trainingPanel(ctx, team, locked, status) },
    { label: 'Staff', content: staffPanel(ctx, team, locked, status) },
    { label: 'Squadra', content: squadPanel(team) },
  ], 'management-tabs'));
}
