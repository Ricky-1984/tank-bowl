// Pagina Tattiche: formazione, piano gara e scouting avversaria in
// tab, azioni in alto e card affiancate su desktop per ridurre lo
// scrolling. Ogni scelta si salva subito, senza ricaricare la pagina.
import { el, teamBadge } from '../components/team-badge.js';
import { renderTabs } from '../components/tabs.js';
import { userTeam } from '../../state/game-state.js';
import { nextAction, teamById } from '../../engine/season.js';
import { teamRatings } from '../../engine/team-generator.js';
import {
  MAX_SAVED_FORMATIONS, SITUATION_PACKAGES, SLOT_UNITS, STARTER_SLOTS,
  TACTIC_OPTIONS, applyFormation, autoDepthChart, deleteFormation,
  effectiveOverall, ensureManagement, fieldStarters, injuredPlayers, isAvailable,
  managementSummary, matchupCorner, matchupTarget, saveFormation,
  returnerFor, returnerValue, setMatchup, setReturner, setSituationPackage,
  setStarter, setTactic, sortedByRole,
  turnoverDepthChart,
} from '../../engine/management.js';
import { ROLE_LABELS } from './roster.js';
import { opponentScoutingHistory, tendencyIdentity } from '../../engine/scouting.js';
import { playerNumber } from '../components/player-avatar.js';
import {
  ensureTeamIdentity, identityFor, isCaptain, readableOn, resolvedKitColors,
} from '../../engine/team-identity.js';
import { kitSvg } from '../components/team-kit.js';

// Token formazione come mini-maglia casa col numero: piccola (22px)
// e con il valore effettivo spostato nel badge ruolo, così il gettone
// resta alto quasi come prima e a 360/390px non copre i vicini più di
// quanto già facesse. Solo presentazione: click, drag (assente) e
// layout del campo non cambiano. Chiamate difensive per vecchi save.
function formationKitArt(team, player, season) {
  const safe = (build) => { try { return build() || ''; } catch { return ''; } };
  const captain = safe(() => isCaptain(team, player)) === true;
  const championPatch = season != null
    && Number(safe(() => identityFor(team))?.championPatchSeason) === Number(season);
  const surname = player.name.split(' ').slice(-1)[0].toUpperCase();
  const svg = safe(() => kitSvg(team, 'home', {
    number: playerNumber(player), name: surname, captain,
    championPatch: championPatch ? season : false, view: 'front',
  }));
  if (!svg) return null;
  const wrap = el('span', 'formation-token-kit');
  wrap.setAttribute('aria-hidden', 'true');
  wrap.style.cssText = 'display:inline-flex;width:22px;height:22px;flex:0 0 auto;pointer-events:none';
  wrap.innerHTML = svg;
  const node = wrap.querySelector('svg');
  if (node) node.style.cssText = 'width:100%;height:100%;display:block';
  return wrap;
}

// Colore maglia casa risolto per il fondo del token, con fallback ai
// colori squadra storici se l'identità non è ancora disponibile.
function homeKitColor(team, keys, fallback) {
  try {
    const colors = resolvedKitColors(team, 'home') ?? {};
    for (const key of keys) {
      if (/^#[0-9a-f]{6}$/i.test(colors[key] ?? '')) return colors[key];
    }
  } catch { /* fallback sotto */ }
  return fallback;
}

const UNIT_LABELS = { attacco: 'Attacco', difesa: 'Difesa', speciali: 'Speciali' };
// Schema immersivo sul campo (richiesta Riccardo): linea di
// scrimmage a tutta larghezza, 5 OL al centro, 2 WR su un lato,
// TE + WR sull'altro, QB dietro la linea e RB dietro il QB.
// Coordinate in percentuale (x, y) dentro il campo.
const FIELD_POSITIONS = {
  attacco: {
    'WR-0': [6, 30], 'WR-1': [17, 41],
    'OL-0': [31, 30], 'OL-1': [40.5, 30], 'OL-2': [50, 30],
    'OL-3': [59.5, 30], 'OL-4': [69, 30],
    'TE-0': [79.5, 30], 'WR-2': [93, 41],
    'QB-0': [50, 61], 'RB-0': [50, 84],
  },
  difesa: {
    'DL-0': [34, 30], 'DL-1': [44.7, 30], 'DL-2': [55.3, 30], 'DL-3': [66, 30],
    'LB-0': [28, 54], 'LB-1': [50, 54], 'LB-2': [72, 54],
    'CB-0': [7, 41], 'S-0': [36, 81], 'S-1': [64, 81], 'CB-1': [93, 41],
  },
  speciali: {
    'LS-0': [50, 30], 'K-0': [26, 56], 'P-0': [74, 56],
    'KR-0': [26, 84], 'PR-0': [74, 84],
  },
};
const FIELD_CAPTIONS = {
  attacco: 'Schema offensivo: 2 WR a sinistra, TE e WR a destra, QB e RB dietro la linea',
  difesa: 'Schema difensivo: 4 DL sulla linea, 3 LB dietro, 2 CB larghi e 2 S profonde',
  speciali: 'Speciali: long snapper, kicker, punter e returner KR/PR',
};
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
      ? `🤕 ${summary.injured.length} infortunati: ${summary.injured.slice(0, 3).map((p) => `${p.name} (${p.injuryDays} gg)`).join(', ')}. In campo entra la migliore riserva disponibile.`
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
    (isAvailable(player) ? '' : `, infortunato per ${player.injuryDays} giorni`);
}

function formationPanel(ctx, team, locked, status, onFormationChange) {
  try { ensureTeamIdentity(team); } catch { /* identità opzionale */ }
  const wrap = el('div', 'management-panel');
  wrap.append(el('p', 'muted',
    'Schema sul campo: tocca un giocatore per cambiarlo dalla modale del ruolo. ' +
    'In Speciali, KR/PR sono i returner: automatico = RB non titolare sul kickoff e WR non titolare sul punt. ' +
    'Puoi forzare un titolare, ma paga più fatica e rischio infortunio.'));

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
    if (entry.kind === 'returner') {
      const player = returnerFor(team, entry.returnerSlot);
      const mode = team.returners[entry.returnerSlot].mode;
      button.replaceChildren();
      const roleBadge = el('span', 'formation-token-role',
        `${role}${player ? ` · ${returnerValue(player, entry.returnerSlot).toFixed(0)}` : ''}`);
      button.append(roleBadge);
      if (player) {
        const kit = formationKitArt(team, player, ctx.state.season);
        if (kit) button.append(kit);
        const surname = player.name.split(' ').slice(-1)[0];
        const name = el('span', 'formation-player-name', surname);
        name.title = player.name;
        button.append(name);
        button.setAttribute('aria-label',
          `${entry.returnerTitle}: ${player.name} (${player.role}), valore ritorno ${returnerValue(player, entry.returnerSlot).toFixed(0)}, ${mode === 'auto' ? 'automatico' : 'scelta manuale'}, ${playerMetricsLabel(player)}. Cambia returner`);
      } else {
        button.append(el('span', 'formation-player-name', '—'));
        button.setAttribute('aria-label', `${entry.returnerTitle}: nessun returner disponibile. Scegli il returner`);
      }
      return;
    }
    const player = team.roster.find((candidate) => candidate.id === team.depthChart[role][slot]);
    const label = slotLabel(role, slot, count);
    button.replaceChildren();
    const roleBadge = el('span', 'formation-token-role', label);
    if (!player) {
      button.append(roleBadge, el('span', 'formation-player-name', '—'));
      button.setAttribute('aria-label', `${label}: nessun titolare. Scegli il titolare`);
      return;
    }
    const surname = player.name.split(' ').slice(-1)[0];
    const name = el('span', 'formation-player-name', surname);
    name.title = player.name;
    // Valore nel badge ruolo (QB · 87): fa posto alla mini-maglia
    // senza allungare il token; l'infortunio resta visibile.
    roleBadge.textContent = `${label} · ${effectiveOverall(player).toFixed(0)}${isAvailable(player) ? '' : ' 🤕'}`;
    const kit = formationKitArt(team, player, ctx.state.season);
    button.append(roleBadge);
    if (kit) button.append(kit);
    button.append(name);
    // Patch capitano in angolo, sopra il bordo: non copre nome/valore
    // e non intercetta il tocco (il click resta del pulsante).
    let captain = false;
    try { captain = isCaptain(team, player) === true; } catch { captain = false; }
    if (captain) {
      const patch = el('span', 'formation-captain-patch', 'C');
      patch.setAttribute('aria-hidden', 'true');
      patch.style.cssText = 'position:absolute;top:-6px;right:-6px;width:16px;height:16px;'
        + 'display:inline-flex;align-items:center;justify-content:center;border-radius:50%;'
        + 'background:#ffd23f;color:#17202a;font-size:.62rem;font-weight:900;line-height:1;'
        + 'border:1px solid rgb(0 0 0 / .45);pointer-events:none;z-index:1';
      button.append(patch);
    }
    button.setAttribute('aria-label',
      `${label}: ${player.name}${captain ? ', capitano' : ''}, ${playerMetricsLabel(player)}. Cambia titolare`);
  }

  function refreshSlotButtons(role) {
    for (const entry of slotButtons) {
      if (entry.role === role || (entry.kind === 'returner' && ['WR', 'RB'].includes(role))) {
        renderSlotButton(entry);
      }
    }
  }

  function openDialog(entry) {
    if (locked) return;
    opener = entry.button;
    if (entry.kind === 'returner') {
      const slot = entry.returnerSlot;
      const currentPlayer = returnerFor(team, slot);
      const mode = team.returners[slot].mode;
      dialogTitle.textContent = `Scegli ${entry.returnerTitle} (${entry.role})`;
      dialogDescription.textContent = slot === 'kickoff'
        ? 'Automatico: miglior RB non titolare disponibile. Manuale: qualsiasi WR/RB; un titolare guadagna campo ma paga più fatica e rischio infortunio. Valore ritorno = valore effettivo, ruolo ed età.'
        : 'Automatico: miglior WR non titolare disponibile. Manuale: qualsiasi WR/RB; un titolare guadagna campo ma paga più fatica e rischio infortunio. Valore ritorno = valore effettivo, ruolo ed età.';
      columns.children[1].textContent = 'Rit.';
      options.setAttribute('aria-label', `WR e RB disponibili per ${entry.returnerTitle}`);
      options.replaceChildren();
      const autoOption = el('button', `formation-player-option${mode === 'auto' ? ' is-current' : ''}`);
      autoOption.type = 'button';
      if (mode === 'auto') autoOption.setAttribute('aria-current', 'true');
      const autoIdentity = el('span', 'formation-player-identity');
      autoIdentity.append(
        el('strong', null, 'Automatico'),
        el('small', null, currentPlayer
          ? `Ora: ${currentPlayer.name} (${currentPlayer.role}) · non titolare se disponibile`
          : 'Nessun WR/RB disponibile'),
      );
      autoOption.append(autoIdentity,
        el('span', 'formation-player-metric', currentPlayer ? returnerValue(currentPlayer, slot).toFixed(0) : '—'),
        el('span', 'formation-player-metric', '—'),
        el('span', 'formation-player-metric', '—'),
        el('span', 'formation-player-metric', '—'));
      autoOption.setAttribute('aria-label', `Automatico per ${entry.returnerTitle}${currentPlayer ? `, ora ${currentPlayer.name}` : ''}`);
      autoOption.addEventListener('click', () => {
        setReturner(team, slot, 'auto');
        ctx.save();
        refreshSlotButtons('WR');
        onFormationChange?.();
        status.textContent = `${entry.returnerTitle} in automatico${currentPlayer ? `: ${currentPlayer.name}` : ''}. Formazione salvata.`;
        dialog.close();
      });
      options.append(autoOption);
      const fieldIds = new Set(fieldStarters(team).map((player) => player.id));
      const candidates = team.roster
        .filter((player) => ['WR', 'RB'].includes(player.role))
        .sort((a, b) => returnerValue(b, slot) - returnerValue(a, slot)
          || b.overall - a.overall || a.name.localeCompare(b.name, 'it'));
      for (const player of candidates) {
        const current = mode === 'player' && team.returners[slot].playerId === player.id;
        const starter = fieldIds.has(player.id);
        const option = el('button', `formation-player-option${current ? ' is-current' : ''}`);
        option.type = 'button';
        option.dataset.playerId = player.id;
        if (current) option.setAttribute('aria-current', 'true');
        const identity = el('span', 'formation-player-identity');
        identity.append(
          el('strong', null, `${player.name} (${player.role})${isAvailable(player) ? '' : ` · 🤕 inf. ${player.injuryDays} gg`}`),
          el('small', null, current ? '★ Scelta manuale attuale'
            : starter ? 'Titolare offensivo · più fatica e rischio'
              : 'Non titolare · scelta da special team'),
        );
        option.append(identity,
          el('span', 'formation-player-metric', returnerValue(player, slot).toFixed(0)),
          el('span', 'formation-player-metric', String(player.form)),
          el('span', 'formation-player-metric', String(player.morale)),
          el('span', 'formation-player-metric', String(player.condition)));
        option.setAttribute('aria-label',
          `Scegli ${player.name} (${player.role}) per ${entry.returnerTitle}, valore ritorno ${returnerValue(player, slot).toFixed(0)}, ${starter ? 'titolare offensivo' : 'non titolare'}, ${playerMetricsLabel(player)}`);
        option.addEventListener('click', () => {
          if (!setReturner(team, slot, 'player', player.id)) return;
          ctx.save();
          refreshSlotButtons('WR');
          onFormationChange?.();
          status.textContent = `${player.name} è il returner ${entry.role} manuale. Formazione salvata.`;
          dialog.close();
        });
        options.append(option);
      }
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      (options.querySelector('.is-current') ?? options.querySelector('button') ?? close).focus();
      return;
    }
    dialogDescription.textContent = 'Tocca un giocatore per metterlo titolare. Se è già titolare in un altro slot dello stesso ruolo, i due si scambiano di posto.';
    columns.children[1].textContent = 'Eff.';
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
        el('strong', null, `${player.name}${isAvailable(player) ? '' : ` · 🤕 inf. ${player.injuryDays} gg`}`),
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
    const field = el('div', 'formation-field');
    field.setAttribute('role', 'group');
    field.setAttribute('aria-label', FIELD_CAPTIONS[unit]);
    // Fondo token dai colori risolti della divisa casa (fallback ai
    // colori squadra storici per i vecchi salvataggi).
    const tokenColor = homeKitColor(
      team, ['jersey', 'primary', 'shirt', 'main', 'body'], team.color);
    field.style.setProperty('--team-color', tokenColor);
    // Testo token per contrasto sul fondo effettivo, come il banner
    // partita: colore principale chiaro/bianco scelto dall'utente
    // -> testo scuro, mai bianco su bianco. Il badge ruolo resta
    // bianco sul suo fondo scuro (CSS).
    const tokenText = readableOn(tokenColor, ['#ffffff', '#101820']);
    field.style.setProperty('--team-text', tokenText);
    field.style.setProperty('--team-text-shadow', tokenText === '#ffffff'
      ? '0 1px 2px rgb(0 0 0 / .6)' : '0 1px 2px rgb(255 255 255 / .45)');
    field.style.setProperty('--team-accent',
      homeKitColor(team, ['accent', 'trim', 'secondary', 'stripe'], team.accent));
    const los = el('div', 'formation-los');
    los.setAttribute('aria-hidden', 'true');
    const caption = el('span', 'formation-field-caption', FIELD_CAPTIONS[unit]);
    caption.setAttribute('aria-hidden', 'true');
    field.append(los, caption);
    const entries = [];
    for (const role of roles) {
      const count = STARTER_SLOTS.find(([slotRole]) => slotRole === role)[1];
      for (let slot = 0; slot < count; slot++) {
        const [x, y] = FIELD_POSITIONS[unit][`${role}-${slot}`] ?? [50, 50];
        const button = el('button', 'formation-player-button formation-token');
        button.type = 'button';
        button.disabled = locked;
        button.style.left = `${x}%`;
        button.style.top = `${y}%`;
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-controls', dialog.id);
        const entry = { button, role, slot, count, x, y };
        slotButtons.push(entry);
        entries.push(entry);
        renderSlotButton(entry);
        button.addEventListener('click', () => openDialog(entry));
      }
    }
    if (unit === 'speciali') {
      for (const [returnerSlot, role, returnerTitle] of [
        ['kickoff', 'KR', 'Ritorno kickoff'],
        ['punt', 'PR', 'Ritorno punt'],
      ]) {
        const [x, y] = FIELD_POSITIONS.speciali[`${role}-0`];
        const button = el('button', 'formation-player-button formation-token');
        button.type = 'button';
        button.disabled = locked;
        button.style.left = `${x}%`;
        button.style.top = `${y}%`;
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-controls', dialog.id);
        const entry = {
          button, role, slot: 0, count: 1, x, y,
          kind: 'returner', returnerSlot, returnerTitle,
        };
        slotButtons.push(entry);
        entries.push(entry);
        renderSlotButton(entry);
        button.addEventListener('click', () => openDialog(entry));
      }
    }
    // Ordine di tabulazione come si legge lo schema: riga per riga.
    entries.sort((a, b) => a.y - b.y || a.x - b.x);
    for (const entry of entries) field.append(entry.button);
    return { label: UNIT_LABELS[unit], content: field };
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


function packageGroup(ctx, team, group, locked, status) {
  const definition = SITUATION_PACKAGES[group];
  const fieldset = el('fieldset', 'card tactic-card');
  fieldset.append(el('legend', null, definition.label));
  fieldset.append(el('p', 'muted', definition.description));
  const options = el('div', 'tactic-options');
  for (const option of definition.options) {
    const label = el('label', 'tactic-option');
    const input = el('input');
    input.type = 'radio';
    input.name = `package-${group}`;
    input.value = option.id;
    input.checked = team.playbook.packages[group] === option.id;
    input.disabled = locked;
    input.addEventListener('change', () => {
      if (!input.checked || !setSituationPackage(team, group, option.id)) return;
      ctx.save();
      status.textContent = `${definition.label}: ${option.label}. Pacchetto salvato e attivo dalla prossima partita.`;
    });
    const text = el('span');
    text.append(el('strong', null, option.label), el('small', null, option.description));
    label.append(input, text);
    options.append(label);
  }
  fieldset.append(options);
  return fieldset;
}

function savedFormationsCard(ctx, team, locked, status) {
  const card = el('section', 'card tactic-card playbook-saved');
  card.append(el('h3', null, 'Formazioni salvate'));
  card.append(el('p', 'muted',
    `Fotografia di piano gara, pacchetti e matchup, richiamabile con un tocco. Massimo ${MAX_SAVED_FORMATIONS}.`));
  const list = el('div', 'playbook-saved-list');
  const renderList = () => {
    list.replaceChildren();
    if (!team.playbook.saved.length) {
      list.append(el('p', 'muted', 'Nessuna formazione salvata: imposta piano gara e pacchetti, poi salvala con un nome.'));
      return;
    }
    for (const formation of team.playbook.saved) {
      const row = el('div', 'playbook-saved-row');
      const apply = el('button', 'button', formation.name);
      apply.type = 'button';
      apply.disabled = locked;
      apply.setAttribute('aria-label', `Applica la formazione ${formation.name}`);
      apply.addEventListener('click', () => {
        if (!applyFormation(team, formation.id)) return;
        ctx.save();
        status.textContent = `Formazione “${formation.name}” applicata: piano gara, pacchetti e matchup aggiornati.`;
        ctx.refresh?.();
      });
      const remove = el('button', 'button', 'Elimina');
      remove.type = 'button';
      remove.disabled = locked;
      remove.setAttribute('aria-label', `Elimina la formazione ${formation.name}`);
      remove.addEventListener('click', () => {
        if (!deleteFormation(team, formation.id)) return;
        ctx.save();
        status.textContent = `Formazione “${formation.name}” eliminata.`;
        renderList();
      });
      row.append(apply, remove);
      list.append(row);
    }
  };
  renderList();
  const form = el('div', 'playbook-save-row');
  const input = el('input');
  input.type = 'text';
  input.maxLength = 32;
  input.placeholder = 'Nome formazione, es. Attacco aereo';
  input.setAttribute('aria-label', 'Nome della nuova formazione');
  input.disabled = locked;
  const save = el('button', 'button primary', 'Salva attuale');
  save.type = 'button';
  save.disabled = locked;
  save.addEventListener('click', () => {
    const result = saveFormation(team, input.value);
    if (!result.ok) {
      status.textContent = result.reason;
      input.focus();
      return;
    }
    ctx.save();
    status.textContent = `Formazione “${result.formation.name}” salvata.`;
    input.value = '';
    renderList();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); save.click(); }
  });
  form.append(input, save);
  card.append(list, form);
  return card;
}

function matchupCard(ctx, team, opponent, locked, status) {
  const card = el('section', 'card tactic-card playbook-matchup');
  card.append(el('h3', null, 'Matchup uomo a uomo'));
  const target = opponent ? matchupTarget(opponent) : null;
  card.append(el('p', 'muted', target
    ? `Il CB assegnato segue ${target.name} (WR, ${effectiveOverall(target).toFixed(0)} eff.), il miglior ricevitore avversario: viene cercato meno e coperto meglio, ma gli altri ricevitori trovano più spazio.`
    : 'Il CB assegnato segue il miglior WR avversario: viene cercato meno e coperto meglio, ma gli altri ricevitori trovano più spazio.'));
  const options = el('div', 'tactic-options');
  const choices = [
    { mode: 'off', cbId: null, label: 'Nessuno', description: 'Copertura a zona standard.' },
    { mode: 'auto', cbId: null, label: 'Automatico', description: 'Il tuo miglior CB disponibile sul loro miglior WR.' },
    ...sortedByRole(team, 'CB').map((player) => ({
      mode: 'player', cbId: player.id,
      label: player.name,
      description: `CB · ${effectiveOverall(player).toFixed(0)} eff.${isAvailable(player) ? '' : ` · 🤕 inf. ${player.injuryDays} gg`}`,
    })),
  ];
  for (const choice of choices) {
    const label = el('label', 'tactic-option');
    const input = el('input');
    input.type = 'radio';
    input.name = 'playbook-matchup';
    input.checked = team.playbook.matchup.mode === choice.mode
      && (choice.mode !== 'player' || team.playbook.matchup.cbId === choice.cbId);
    input.disabled = locked;
    input.addEventListener('change', () => {
      if (!input.checked || !setMatchup(team, choice.mode, choice.cbId)) return;
      ctx.save();
      const corner = matchupCorner(team);
      status.textContent = corner
        ? `Matchup attivo: ${corner.name} sul miglior WR avversario.`
        : 'Matchup disattivato: copertura a zona standard.';
    });
    const text = el('span');
    text.append(el('strong', null, choice.label), el('small', null, choice.description));
    label.append(input, text);
    options.append(label);
  }
  card.append(options);
  return card;
}

function playbookPanel(ctx, team, opponent, locked, status) {
  const wrap = el('div', 'management-panel');
  wrap.append(el('p', 'muted',
    'Formazioni nominate, pacchetti per situazione e matchup: ogni scelta ha un vantaggio e un costo, nessuna è sempre migliore.'));
  const top = el('div', 'tactic-grid playbook-grid');
  top.append(savedFormationsCard(ctx, team, locked, status), matchupCard(ctx, team, opponent, locked, status));
  const packages = el('div', 'tactic-grid playbook-grid');
  for (const group of Object.keys(SITUATION_PACKAGES)) {
    packages.append(packageGroup(ctx, team, group, locked, status));
  }
  wrap.append(top, packages);
  return wrap;
}

function scoutingHistoryCard(ctx, team) {
  const history = opponentScoutingHistory(ctx.state, team.id);
  const card = el('section', 'card scouting-history');
  card.append(el('h4', null, `Scouting storico — ${team.city} ${team.name}`.replace(/\s+/g, ' ').trim()));
  if (!history.rows.length) {
    card.append(el('p', 'muted',
      'Nessuna partita con box score registrata finora: le tendenze compaiono dopo le prime partite e restano in archivio stagione dopo stagione.'));
    return card;
  }
  const { summary } = history;
  const trend = (value, suffix) => value == null || value === 0
    ? '' : ` (${value > 0 ? '+' : ''}${value}${suffix} vs stagione precedente)`;
  card.append(el('p', null,
    `Identità recente: ${summary.identity} · ${summary.passShare}% passaggi di media su ${summary.seasons} ${summary.seasons === 1 ? 'stagione' : 'stagioni'} (${summary.games} partite) · ` +
    `${summary.pointsForPerGame} punti fatti e ${summary.pointsAgainstPerGame} subiti a partita · ` +
    `${summary.takeawaysPerGame} palle recuperate e ${summary.sacksMadePerGame} sack a partita.`));
  if (summary.passShareTrend != null) {
    card.append(el('p', 'muted',
      `Trend ultima stagione: passaggi${trend(summary.passShareTrend, ' punti %') || ' stabili'}, ` +
      `punti fatti${trend(summary.pointsTrend, '') || ' stabili'}, ` +
      `difesa${summary.defenseTrend > 0 ? ` in miglioramento di ${summary.defenseTrend} punti subiti` : summary.defenseTrend < 0 ? ` in peggioramento di ${Math.abs(summary.defenseTrend)} punti subiti` : ' stabile'}.`));
  }
  // Tabella ridisegnata per stare tutta a schermo desktop (1280 e
  // 1024 con sidebar aperta): le 11 colonne originali sono raggruppate
  // in 6, con valori accoppiati e dettaglio muted sotto il valore
  // principale. Nessuno scroll orizzontale.
  const table = el('table', 'scouting-table');
  const caption = el('caption', 'sr-only',
    `Tendenze stagionali di ${team.city} ${team.name}: attacco con percentuale di passaggi e yard passate e corse a partita, punti fatti e subiti a partita, difesa con palle recuperate e sack a partita.`);
  table.append(caption);
  const colgroup = el('colgroup');
  for (const width of ['15%', '11%', '24%', '15%', '17%', '18%']) {
    const col = el('col');
    col.style.width = width;
    colgroup.append(col);
  }
  table.append(colgroup);
  const thead = el('thead');
  const headRow = el('tr');
  for (const [label, detail] of [
    ['Stagione', 'identità'],
    ['Record', 'partite'],
    ['Attacco', '% pass · yard pass/corsa'],
    ['Punti', 'fatti–subiti / partita'],
    ['Difesa', 'recuperi · sack / partita'],
    ['Tattiche', 'chiusura stagione'],
  ]) {
    const th = el('th');
    th.scope = 'col';
    th.append(el('span', 'scouting-head-label', label), el('span', 'scouting-head-detail', detail));
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = el('tbody');
  const cell = (main, detail) => {
    const td = el('td');
    td.append(el('span', 'scouting-cell-main', String(main)));
    if (detail) td.append(el('span', 'scouting-cell-detail', String(detail)));
    return td;
  };
  for (const row of history.rows) {
    const tacticText = row.tactics
      ? [TACTIC_OPTIONS.offense.find((o) => o.id === row.tactics.offense)?.label,
        TACTIC_OPTIONS.defense.find((o) => o.id === row.tactics.defense)?.label,
        TACTIC_OPTIONS.tempo.find((o) => o.id === row.tactics.tempo)?.label]
        .filter(Boolean).join(' · ')
      : '—';
    const tr = el('tr');
    tr.append(
      cell(`${row.season}${row.inProgress ? ' (in corso)' : ''}`, tendencyIdentity(row)),
      cell(`${row.wins}-${row.losses}-${row.ties ?? 0}`, `${row.games} partite`),
      cell(`${row.passShare}% passaggi`, `${row.passYardsPerGame} / ${row.runYardsPerGame} yard · ${row.playsPerGame} giocate`),
      cell(`${row.pointsForPerGame}–${row.pointsAgainstPerGame}`, null),
      cell(`${row.takeawaysPerGame} recuperi`, `${row.sacksMadePerGame} sack`),
      cell(tacticText, null),
    );
    tbody.append(tr);
  }
  table.append(thead, tbody);
  card.append(table);
  if (history.missingSeasons.length) {
    card.append(el('p', 'muted',
      `Stagioni ${history.missingSeasons.join(', ')}: tendenze non registrate (archiviate prima dello scouting storico); da ora in poi ogni stagione viene salvata.`));
  }
  return card;
}

function opponentPanel(ctx, opponent) {
  const wrap = el('div', 'management-panel');
  const cpuTeams = ctx.state.teams.filter((team) => !team.isUser);
  let selected = opponent ?? cpuTeams[0] ?? null;
  const selectorCard = el('section', 'card');
  selectorCard.append(el('h4', null, 'Squadra da scoutare'));
  selectorCard.append(el('p', 'muted', opponent
    ? 'Parte dalla prossima avversaria: scegli un\'altra CPU per vedere le sue tendenze nelle stagioni passate.'
    : 'Nessuna prossima avversaria in questo turno: scegli comunque una CPU per il suo scouting storico.'));
  const chips = el('div', 'chip-group');
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', 'Squadra avversaria da scoutare');
  const detail = el('div', 'opponent-detail');
  function renderDetail() {
    detail.replaceChildren();
    if (!selected) return;
    const ratings = teamRatings(selected);
    const summary = managementSummary(selected);
    const grid = el('div', 'management-grid');
    const card = el('section', 'card');
    card.append(el('h4', null, selected.id === opponent?.id ? 'Prossima avversaria' : 'Avversaria'), teamBadge(selected));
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
      const option = TACTIC_OPTIONS[group].find((item) => item.id === selected.tactics[group]);
      return `${label}: ${option?.label ?? selected.tactics[group]}`;
    });
    card.append(el('p', null, tacticLabels.join(' · ')));
    const rosterLink = el('a', 'button', 'Vedi rosa avversaria');
    rosterLink.href = `#/squadra/${encodeURIComponent(selected.id)}`;
    card.append(rosterLink);
    grid.append(card);

    const key = el('section', 'card');
    key.append(el('h4', null, 'Chiave e assenze'));
    const keyPlayers = [...selected.roster]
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
    const injured = injuredPlayers(selected);
    key.append(el('p', injured.length ? 'management-warning' : 'muted',
      injured.length
        ? `Assenti: ${injured.map((p) => `${p.name} (${p.role}, ${p.injuryDays} gg)`).join(', ')}.`
        : 'Nessuna assenza per infortunio.'));
    grid.append(key);
    detail.append(grid, scoutingHistoryCard(ctx, selected));
  }
  for (const team of cpuTeams) {
    const chip = el('button', 'chip', `${team.city} ${team.name}`.replace(/\s+/g, ' ').trim());
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(team.id === selected?.id));
    chip.addEventListener('click', () => {
      selected = team;
      chips.querySelectorAll('.chip').forEach((other) => {
        other.setAttribute('aria-pressed', String(other === chip));
      });
      renderDetail();
    });
    chips.append(chip);
  }
  selectorCard.append(chips);
  wrap.append(selectorCard, detail);
  renderDetail();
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
  const turnover = el('button', 'button', 'Turnover automatico');
  turnover.type = 'button';
  turnover.disabled = locked;
  turnover.title = 'Manda a riposo i titolari sostituendoli con le migliori riserve disponibili: utile a qualificazione o seed già bloccati, prima dei playoff. Chi non ha riserva resta in campo.';
  turnover.setAttribute('aria-label',
    'Turnover automatico: manda a riposo i titolari sostituendoli con le migliori riserve disponibili. Chi non ha riserva resta in campo.');
  turnover.addEventListener('click', () => {
    const result = turnoverDepthChart(team);
    ctx.save();
    ctx.refresh?.();
    const nextStatus = document.querySelector('.management-status');
    if (nextStatus) {
      nextStatus.textContent = result.rested.length
        ? `Turnover automatico: ${result.rested.length} titolari a riposo, sostituiti dalle migliori riserve disponibili` +
          (result.kept.length ? `; ${result.kept.length} restano in campo perché senza riserva disponibile` : '') +
          '. Formazione automatica rimette i migliori.'
        : 'Turnover automatico: nessuna riserva disponibile, formazione invariata.';
    }
  });
  const trainingLink = el('a', 'button', 'Allenamento');
  trainingLink.href = '#/allenamento';
  actions.append(auto, turnover);
  if (fixture) {
    const matchLink = el('a', 'button', 'Vai alla partita');
    matchLink.href = '#/partita';
    actions.append(matchLink);
  }
  actions.append(trainingLink);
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
    { label: 'Playbook', content: playbookPanel(ctx, team, opponent, locked, status) },
    { label: 'Avversaria', content: opponentPanel(ctx, opponent) },
  ], 'management-tabs'));
}
