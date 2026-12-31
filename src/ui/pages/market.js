// Pagina Mercato (fase 4): draft, free agency unica, scambi, tagli
// e registro scelte in tab. Azioni in alto, liste lunghe con scroll
// interno o modale: niente pagine infinite, scelte facili da toccare.
import { el, teamBadge } from '../components/team-badge.js';
import { currentLocale } from '../../utils/language.js';
import { renderTabs } from '../components/tabs.js';
import { infoTooltip } from '../components/info-tooltip.js';
import { compareButton } from '../components/player-compare.js';
import { showConfirmDialog } from '../components/message-dialog.js';
import { userTeam } from '../../state/game-state.js';
import { conferenceLabel, divisionLabel } from '../../data/names.js';
import { calendarInfo, startRegularSeason } from '../../engine/season.js';
import { formatDateShort } from '../../engine/calendar.js';
import {
  capSummary, financeSummary, formatMoney, formatSignedMoney,
} from '../../engine/finances.js';
import {
  DRAFT_ROUNDS, FREE_AGENT_SIGNING_BONUS_RATE, IN_SEASON_PHASES, PRACTICE_OFFER_MIN_OVERALL,
  PRACTICE_OFFER_WEEKLY_LIMIT, PRACTICE_SQUAD_LIMIT,
  PRESEASON_LIMIT, ROSTER_LIMIT,
  acceptPracticeOffer, autoCutRoster, buyoutQuote, closeFreeAgency, cpuPracticeSquadPlayers,
  currentDraftPick, cutPlayer, dismissPracticeOffer, ensureInSeasonFreeAgents, evaluateTrade,
  effectiveFreeAgentAskingPrice, executeTrade, freeAgentWithinCap,
  generateTradeOffers, makeDraftPick,
  offerForCpuPracticePlayer, packageTradeValue, pickLabel, pickValue, playerTradeValue,
  practiceContractSalary, practicePromotionSalary, practiceSquadOffers,
  promotePracticePlayer, releasePracticePlayer,
  retainedSalaryPlan, userPracticeOfferStatus,
  scoutEstimate, signFreeAgent, signFreeAgentToPracticeSquad,
  signRecommendedFreeAgents, simulateDraftUntilUser,
  teamLabel, teamPicks,
} from '../../engine/market.js';
import { sortedByRole, starterIds } from '../../engine/management.js';
import { ROSTER_TEMPLATE } from '../../engine/team-generator.js';
import { playerNumber } from '../components/player-avatar.js';
import { ensureTeamIdentity, identityFor, isCaptain } from '../../engine/team-identity.js';
import { helmetSvg, kitSvg, monogramSvg, wordmarkHtml } from '../components/team-kit.js';

// Presentazione del nuovo acquisto (scelta draft / firma free agency):
// maglia casa fronte e retro con numero e cognome, casco,
// monogramma/wordmark. Modale dopo l'esito, già registrato: chiuderla
// non cambia nulla, nessuna logica di mercato toccata. Arte piccola e
// con wrap per stare a 360/390px senza coprire testi o azioni.
function marketIdentityArt(svg, size, className) {
  if (!svg) return null;
  const wrap = el('span', className);
  wrap.setAttribute('aria-hidden', 'true');
  wrap.style.cssText = `display:inline-flex;flex:0 0 auto;width:${size}px;height:${size}px;max-width:100%;pointer-events:none`;
  wrap.innerHTML = svg;
  const node = wrap.querySelector('svg');
  if (node) node.style.cssText = 'width:100%;height:100%;display:block';
  return wrap;
}
function marketKitStrip(team, player, season) {
  try { ensureTeamIdentity(team); } catch { /* identità opzionale */ }
  const safe = (build) => { try { return build() || ''; } catch { return ''; } };
  const captain = player ? safe(() => isCaptain(team, player)) === true : false;
  const championPatch = season != null
    && Number(safe(() => identityFor(team))?.championPatchSeason) === Number(season);
  const surname = player ? player.name.split(' ').slice(-1)[0].toUpperCase() : '';
  const strip = el('div', 'market-kit-strip');
  strip.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:.6rem 1rem;margin:.6rem 0;max-width:100%';
  const figure = (art, caption) => {
    if (!art) return;
    const box = el('figure', 'market-kit-figure');
    box.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:.2rem;margin:0;min-width:0';
    const cap = el('figcaption', 'muted', caption);
    cap.style.cssText = 'font-size:.72rem;font-weight:700;text-align:center';
    box.append(art, cap);
    strip.append(box);
  };
  const kitOptions = {
    number: player && player.number !== '' ? playerNumber(player) : '',
    name: surname, captain, championPatch: championPatch ? season : false,
  };
  figure(marketIdentityArt(safe(() => kitSvg(team, 'home', { ...kitOptions, view: 'front' })), 76, 'market-kit-art'), 'Maglia · fronte');
  figure(marketIdentityArt(safe(() => kitSvg(team, 'home', { ...kitOptions, view: 'back' })), 76, 'market-kit-art'), 'Maglia · retro');
  figure(marketIdentityArt(safe(() => helmetSvg(team, 'home')), 64, 'market-helmet-art'), 'Casco');
  const brand = el('div', 'market-kit-brand');
  brand.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:.5rem;min-width:0;max-width:100%';
  const monogram = marketIdentityArt(safe(() => monogramSvg(team)), 40, 'market-monogram-art');
  if (monogram) brand.append(monogram);
  const wordmark = safe(() => wordmarkHtml(team));
  if (wordmark) {
    const mark = el('span', 'market-wordmark');
    mark.style.cssText = 'min-width:0;max-width:100%;overflow-wrap:anywhere;font-weight:900';
    mark.innerHTML = wordmark;
    brand.append(mark);
  }
  if (brand.children.length) strip.append(brand);
  return strip.children.length ? strip : null;
}

// Modale di presentazione dopo scelta/firma riuscita. Il messaggio di
// stato in pagina resta quello di sempre: questa è solo la vetrina.
function presentSigning(team, player, season, { title, detail }) {
  if (!player || typeof document === 'undefined') return;
  document.querySelector('.market-signing-dialog')?.remove();
  const dialog = el('dialog', 'management-dialog market-dialog market-signing-dialog');
  dialog.setAttribute('aria-labelledby', 'market-signing-title');
  const header = el('div', 'management-dialog-header');
  const heading = el('h3', null, title);
  heading.id = 'market-signing-title';
  const close = el('button', 'button', 'Chiudi');
  close.type = 'button';
  header.append(heading, close);
  const body = el('div', 'management-dialog-body');
  body.style.textAlign = 'center';
  const strip = marketKitStrip(team, player, season);
  if (strip) body.append(strip);
  body.append(el('p', null,
    `#${playerNumber(player)} ${player.name} · ${player.role} · ${player.age} anni`));
  if (detail) body.append(el('p', 'muted', detail));
  const actions = el('div', 'action-row');
  actions.style.justifyContent = 'center';
  const profile = el('a', 'button', 'Scheda giocatore');
  profile.href = `#/giocatore/${encodeURIComponent(player.id)}`;
  profile.addEventListener('click', () => dialog.close());
  actions.append(profile);
  body.append(actions);
  dialog.append(header, body);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    document.querySelector('.market-tabs .box-tab[aria-selected="true"]')?.focus();
  });
  document.body.append(dialog);
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  close.focus();
}

const ROLES = ['Tutti', 'QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S', 'K', 'P', 'LS'];

function metric(label, value) {
  const row = el('div', 'management-metric');
  row.append(el('span', null, label), el('strong', null, String(value)));
  return row;
}

function phaseText(state) {
  return {
    regular: 'Stagione regolare: offerte martedì con scadenza venerdì, trade deadline martedì dopo la settimana 9',
    wildcard: 'Playoff: trade deadline passata, practice squad gestibile fino a fine stagione',
    divisional: 'Playoff: trade deadline passata, practice squad gestibile fino a fine stagione',
    conference: 'Conference Finals: trade deadline passata, practice squad gestibile fino a fine stagione',
    final: 'Settimana di riposo e finale: trade deadline passata',
    'season-end': 'Stagione finita: Continua in alto apre l’offseason',
    'offseason-draft': `Draft ${state.season}: 7 round, ordine NFL per record ed eliminazioni playoff`,
    'offseason-free-agency': 'Free agency unica: firma fino a 60, poi chiudi la finestra',
    preseason: 'Preseason: tagli da 60 a 53, practice squad max 10',
  }[state.phase] ?? state.phase;
}

// Chip ruolo con conteggio disponibili: si vede subito dove c'è
// scelta e dove la lista è vuota, senza cliccare a vuoto.
// `current` arriva dalla vista ricordata, così dopo una scelta o
// una firma il filtro non si resetta.
function roleChips(onChange, { counts = null, current = 'Tutti' } = {}) {
  const wrap = el('div', 'chip-group market-role-chips');
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', 'Filtra per ruolo');
  let selected = current;
  const sync = () => {
    wrap.querySelectorAll('.market-chip').forEach((chip) => {
      chip.setAttribute('aria-pressed', String(chip.dataset.role === selected));
    });
  };
  for (const role of ROLES) {
    const count = counts ? (role === 'Tutti' ? counts.total : counts[role] ?? 0) : null;
    const button = el('button', 'chip market-chip',
      count === null ? role : `${role} ${count}`);
    button.type = 'button';
    button.dataset.role = role;
    button.setAttribute('aria-label',
      count === null ? `Ruolo ${role}` : `Ruolo ${role}: ${count} disponibili`);
    button.addEventListener('click', () => {
      selected = role;
      sync();
      onChange(role);
    });
    wrap.append(button);
  }
  wrap.setRole = (role) => { selected = role; sync(); };
  sync();
  return wrap;
}

// Bisogni rosa rispetto alla rosa tipo da 53: quanti mancano per
// ruolo. Serve a draft e free agency per evidenziare chi copre
// un buco vero, invece di scorrere la lista a memoria. Conta solo
// la rosa principale: la practice squad non copre il bisogno
// finché il giocatore non viene promosso.
export function rosterRoleStatus(team) {
  const counts = {};
  for (const player of team.roster) counts[player.role] = (counts[player.role] ?? 0) + 1;
  return Object.fromEntries(ROSTER_TEMPLATE.map(([role, target]) => {
    const current = counts[role] ?? 0;
    return [role, { current, target, missing: Math.max(0, target - current) }];
  }));
}

export function rosterRoleNeeds(team) {
  return Object.fromEntries(Object.entries(rosterRoleStatus(team))
    .map(([role, status]) => [role, status.missing]));
}

// Spiegazione dei bisogni rosa, con i numeri presi dalla rosa tipo
// così non possono sfasarsi dal conteggio vero dei chip.
const templateByRole = Object.fromEntries(ROSTER_TEMPLATE);
export const ROSTER_NEEDS_INFO =
  'Confronto con la rosa tipo da 53: '
  + `QB ${templateByRole.QB}, RB ${templateByRole.RB}, WR ${templateByRole.WR}, `
  + `TE ${templateByRole.TE}, OL ${templateByRole.OL} · `
  + `DL ${templateByRole.DL}, LB ${templateByRole.LB}, CB ${templateByRole.CB}, `
  + `S ${templateByRole.S} · K, P e LS ${templateByRole.K} ciascuno. `
  + 'È una guida, non un obbligo: puoi tenere più giocatori in un ruolo '
  + 'e meno in un altro. Conta solo la rosa principale: la practice squad '
  + 'non copre il bisogno finché non promuovi il giocatore.';

function roleCounts(players) {
  const counts = { total: players.length };
  for (const player of players) counts[player.role] = (counts[player.role] ?? 0) + 1;
  return counts;
}

// Riga bisogni cliccabile: un chip per ruolo scoperto con
// attuale/obiettivo (es. "WR 4/6 · mancano 2"), click = filtro su
// quel ruolo. Accanto all'etichetta l'icona info spiega la rosa
// tipo, così non serve chiedere cosa significa "bisogni".
function needsSummary(team, onPickRole) {
  const status = rosterRoleStatus(team);
  const missing = Object.entries(status).filter(([, roleStatus]) => roleStatus.missing > 0);
  const wrap = el('div', 'market-needs');
  wrap.append(
    el('span', 'market-needs-label', 'Bisogni rosa:'),
    infoTooltip('Bisogni rosa', ROSTER_NEEDS_INFO),
  );
  if (!missing.length) {
    wrap.append(el('span', 'muted',
      'rosa completa per ruolo: almeno il numero tipo in ogni ruolo'));
    return wrap;
  }
  for (const [role, { current, target, missing: count }] of missing) {
    const chip = el('button', 'chip market-chip market-need-chip',
      `${role} ${current}/${target} · mancano ${count}`);
    chip.type = 'button';
    chip.setAttribute('aria-label',
      `Filtra i ${role}: in rosa ${current} su ${target} della rosa tipo, ne mancano ${count}`);
    chip.addEventListener('click', () => onPickRole(role));
    wrap.append(chip);
  }
  return wrap;
}

// Badge in riga su prospetti/free agent: stesso attuale/obiettivo
// dei chip, così il bisogno si legge senza risalire alla riga sopra.
function needBadge(status, role) {
  const roleStatus = status[role];
  return roleStatus?.missing > 0
    ? el('span', 'need-badge',
      `Bisogno rosa · ${role} ${roleStatus.current}/${roleStatus.target} · mancano ${roleStatus.missing}`)
    : null;
}

function toggleChip(label, pressed, onToggle) {
  const button = el('button', 'chip market-chip market-toggle-chip', label);
  button.type = 'button';
  button.setAttribute('aria-pressed', String(pressed));
  button.addEventListener('click', () => {
    const next = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(next));
    onToggle(next);
  });
  return button;
}

function sortSelect(label, options, value, onChange) {
  const wrap = el('label', 'market-sort');
  wrap.append(el('span', null, 'Ordina per'));
  const select = el('select');
  select.setAttribute('aria-label', label);
  for (const [optionValue, optionLabel] of options) {
    const option = el('option', null, optionLabel);
    option.value = optionValue;
    select.append(option);
  }
  select.value = value;
  select.addEventListener('change', () => onChange(select.value));
  wrap.append(select);
  return wrap;
}

// Ordinamenti liste free agent (Firma practice e Free agency):
// a pari merito decidono potenziale/età e infine il nome, così
// l'ordine è stabile e i rookie non restano sepolti dai veterani.
export const FREE_AGENT_SORT_OPTIONS = [
  ['overall', 'Overall'],
  ['potenziale', 'Potenziale'],
  ['eta', 'Più giovani'],
  ['rookie', 'Rookie prima'],
  ['costo', 'Costo basso'],
  ['nome', 'Nome'],
];

export function isRookieFreeAgent(player) {
  return player.contract?.type === 'rookie';
}

export function sortFreeAgents(players, sort = 'overall', costOf = () => 0) {
  const byName = (a, b) => a.name.localeCompare(b.name, 'it');
  const sorters = {
    overall: (a, b) => b.overall - a.overall || b.potential - a.potential
      || a.age - b.age || byName(a, b),
    potenziale: (a, b) => b.potential - a.potential || b.overall - a.overall
      || a.age - b.age || byName(a, b),
    eta: (a, b) => a.age - b.age || b.potential - a.potential
      || b.overall - a.overall || byName(a, b),
    rookie: (a, b) => Number(isRookieFreeAgent(b)) - Number(isRookieFreeAgent(a))
      || b.overall - a.overall || b.potential - a.potential || byName(a, b),
    costo: (a, b) => costOf(a) - costOf(b) || b.overall - a.overall || byName(a, b),
    nome: byName,
  };
  return [...players].sort(sorters[sort] ?? sorters.overall);
}

// Scelta ordinamento/filtro rookie ricordata tra un refresh e
// l'altro (dopo una firma la pagina si ridisegna): niente reset.
const freeAgentViews = new Map();
// Filtro ruolo delle practice avversarie ricordato tra un refresh
// e l'altro, come le altre viste mercato.
const cpuPracticeView = { role: 'Tutti' };
function freeAgentView(key) {
  if (!freeAgentViews.has(key)) {
    freeAgentViews.set(key, {
      sort: 'overall', rookieOnly: false, role: 'Tutti',
      needsOnly: false, affordableOnly: false, maxAge: 0, years: 2,
    });
  }
  return freeAgentViews.get(key);
}

function resetFreeAgentView(view) {
  Object.assign(view, {
    sort: 'overall', rookieOnly: false, role: 'Tutti',
    needsOnly: false, affordableOnly: false, maxAge: 0,
  });
}

// Controlli free agency / firma practice: ordinamento, filtri
// rapidi (rookie, bisogni rosa, entro spazio cap, età massima)
// e reset. Tutto ricordato nella vista tra un refresh e l'altro.
function freeAgentSortControls(view, rookieCount, onChange, { capFilter = false } = {}) {
  const wrap = el('div', 'market-sort-controls');
  wrap.append(sortSelect('Ordina free agent', FREE_AGENT_SORT_OPTIONS, view.sort,
    (value) => { view.sort = value; onChange(); }));
  wrap.append(toggleChip(`Solo rookie (${rookieCount})`, view.rookieOnly,
    (next) => { view.rookieOnly = next; onChange(); }));
  wrap.append(toggleChip('Solo bisogni rosa', view.needsOnly,
    (next) => { view.needsOnly = next; onChange(); }));
  if (capFilter) {
    wrap.append(toggleChip('Entro spazio cap', view.affordableOnly,
      (next) => { view.affordableOnly = next; onChange(); }));
  }
  const ageLabel = el('label', 'market-sort');
  ageLabel.append(el('span', null, 'Età max'));
  const age = el('select');
  age.setAttribute('aria-label', 'Età massima free agent');
  for (const [value, label] of [[0, 'Tutte'], [25, '≤ 25'], [28, '≤ 28'], [30, '≤ 30']]) {
    const option = el('option', null, label);
    option.value = String(value);
    age.append(option);
  }
  age.value = String(view.maxAge);
  age.addEventListener('change', () => { view.maxAge = Number(age.value); onChange(); });
  ageLabel.append(age);
  wrap.append(ageLabel);
  const reset = el('button', 'chip market-chip market-reset-chip', 'Azzera filtri');
  reset.type = 'button';
  reset.addEventListener('click', () => { resetFreeAgentView(view); onChange(true); });
  wrap.append(reset);
  return wrap;
}

// `withinCap` è la verifica cap reale del motore (regola dei 53,
// eccezione minimo, transizione sopra cap), non asking <= spazio:
// firmando il contratto più economico esce dai 53 conteggiati,
// quindi un asking sopra lo spazio può essere firmabile. Null
// dove il filtro cap non esiste (Firma practice).
function filterFreeAgents(players, view, needs, costOf, withinCap) {
  return players
    .filter((player) => view.role === 'Tutti' || player.role === view.role)
    .filter((player) => !view.rookieOnly || isRookieFreeAgent(player))
    .filter((player) => !view.needsOnly || needs[player.role] > 0)
    .filter((player) => !view.maxAge || player.age <= view.maxAge)
    .filter((player) => !view.affordableOnly || withinCap === null
      || withinCap(player));
}

function freeAgentNameLine(player) {
  const line = el('strong', null,
    `${player.name} · ${player.role} · overall ${player.overall} · ${player.age} anni`);
  if (isRookieFreeAgent(player)) {
    line.append(el('span', 'rookie-badge', 'Rookie'));
  }
  return line;
}

function listDialog(titleText, buildBody) {
  const dialog = el('dialog', 'management-dialog market-dialog');
  const header = el('div', 'management-dialog-header');
  const title = el('h3', null, titleText);
  const close = el('button', 'button', 'Chiudi');
  close.type = 'button';
  header.append(title, close);
  const body = el('div', 'management-dialog-body');
  buildBody(body);
  dialog.append(header, body);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
  });
  return { dialog, close };
}

export function renderMarket(root, ctx) {
  const state = ctx.state;
  // Pool rifornito prima della metrica Situazione: senza, il conteggio
  // free agent restava quello scarico di fine tornata CPU.
  ensureInSeasonFreeAgents(state);
  const team = userTeam(state);
  const finance = financeSummary(state, team);
  root.append(el('h2', null, 'Mercato'));
  const status = el('p', 'management-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const calendar = calendarInfo(state);
  status.textContent = `${calendar.dateLabel} · ${phaseText(state)}`
    + (calendar.offseasonWindow
      ? ` · finestra ${formatDateShort(calendar.offseasonWindow.start)}–${formatDateShort(calendar.offseasonWindow.end)}`
      : state.phase === 'regular' ? ` · deadline ${calendar.tradeDeadlineLabel}` : '');
  root.append(status);

  const summary = el('section', 'card management-summary');
  summary.append(el('h3', null, 'Situazione'));
  const metrics = el('div', 'management-metrics');
  metrics.append(
    metric('Rosa', `${team.roster.length}/${state.phase === 'preseason' || state.phase.startsWith('offseason') ? PRESEASON_LIMIT : ROSTER_LIMIT}`),
    metric('Practice squad', `${team.practiceSquad.length}/${PRACTICE_SQUAD_LIMIT}`),
    metric('Cassa', formatMoney(finance.cash)),
    metric('Monte stipendi', formatMoney(finance.payroll)),
    metric('Spazio cap', formatMoney(finance.capSpace)),
    metric('Free agent', state.freeAgents.length),
    metric('Tue scelte future', teamPicks(state, team.id).length),
  );
  summary.append(metrics);
  const topActions = el('div', 'action-row market-top-actions');
  const refresh = (message) => {
    ctx.save();
    ctx.refresh?.();
    if (message) {
      const nextStatus = document.querySelector('.management-status');
      if (nextStatus) nextStatus.textContent = message;
    }
  };
  if (state.phase === 'offseason-draft') {
    const pick = currentDraftPick(state);
    if (pick && pick.ownerTeamId !== team.id) {
      const simulate = el('button', 'button primary', 'Simula fino alla tua scelta');
      simulate.type = 'button';
      simulate.addEventListener('click', () => {
        const made = simulateDraftUntilUser(state);
        refresh(`Simulate ${made.length} scelte CPU. ${phaseText(state)}`);
      });
      topActions.append(simulate);
    }
  }
  if (state.phase === 'offseason-free-agency') {
    const recommended = el('button', 'button', 'Firma consigliati');
    recommended.type = 'button';
    recommended.addEventListener('click', () => {
      const signed = signRecommendedFreeAgents(state, 58);
      refresh(signed ? `Firmati ${signed} free agent consigliati. Rosa a ${team.roster.length}.` : 'Nessuna firma consigliata disponibile.');
    });
    const close = el('button', 'button primary', 'Chiudi free agency');
    close.type = 'button';
    close.addEventListener('click', async () => {
      if (!await showConfirmDialog({
        title: 'Chiudere la free agency?',
        message: 'Le CPU completano le rose e si passa ai tagli preseason. Non si torna indietro.',
        confirmLabel: 'Chiudi free agency',
        danger: true,
        opener: close,
      })) return;
      closeFreeAgency(state);
      refresh('Free agency chiusa. Ora tagli preseason da 60 a 53.');
    });
    topActions.append(recommended, close);
  }
  if (state.phase === 'preseason') {
    const autoCut = el('button', 'button', 'Tagli automatici a 53');
    autoCut.type = 'button';
    const overCap = capSummary(state, team).capSpace !== null
      && capSummary(state, team).capSpace < 0;
    autoCut.disabled = team.roster.length <= ROSTER_LIMIT && !overCap;
    autoCut.addEventListener('click', async () => {
      if (!await showConfirmDialog({
        title: 'Tagli automatici a 53?',
        message: 'Lo staff taglia chi serve per arrivare a 53 giocatori e rientrare nel salary cap.',
        confirmLabel: 'Taglia automaticamente',
        danger: true,
        opener: autoCut,
      })) return;
      const cuts = autoCutRoster(state, team.id);
      const dead = cuts.reduce((sum, cut) => sum + (cut.buyout?.currentDead ?? 0), 0);
      refresh(`Tagliati ${cuts.length} giocatori. Rosa a ${team.roster.length}. Dead cap aggiunto quest'anno: ${formatMoney(dead)}.`);
    });
    const start = el('button', 'button primary', 'Inizia stagione regolare');
    start.type = 'button';
    start.disabled = team.roster.length > ROSTER_LIMIT;
    start.addEventListener('click', () => {
      if (startRegularSeason(state)) refresh(`Stagione ${state.season} iniziata. Buona fortuna!`);
      else status.textContent = team.roster.length > ROSTER_LIMIT
        ? `Prima taglia la rosa a ${ROSTER_LIMIT}.`
        : `Sei sopra il salary cap: spazio ${formatMoney(finance.capSpace)}. Taglia o scambia un contratto pesante, oppure usa i tagli automatici.`;
    });
    topActions.append(autoCut, start);
  }
  if (topActions.children.length) summary.append(topActions);
  root.append(summary);

  const panels = [
    { label: 'Draft', content: draftPanel(ctx, team, refresh, status) },
    { label: 'Free agency', content: freeAgencyPanel(ctx, team, refresh, status) },
    { label: 'Scambi', content: tradesPanel(ctx, team, refresh, status) },
    { label: 'Rosa e practice', content: cutsPanel(ctx, team, refresh, status) },
    { label: 'Scelte', content: picksPanel(ctx, team) },
  ];
  const initial = state.phase === 'offseason-free-agency' ? 1
    : state.phase === 'preseason' || IN_SEASON_PHASES.includes(state.phase) ? 3 : 0;
  root.append(renderTabs('Sezioni mercato', panels, 'management-tabs market-tabs', { initialIndex: initial }));
}

// Ordinamenti prospetti draft, sulle stime dello scout (mai sul
// talento vero): stima, potenziale stimato, bisogni rosa prima,
// più giovani, nome.
export const DRAFT_SORT_OPTIONS = [
  ['stima', 'Stima scout'],
  ['potenziale', 'Potenziale stimato'],
  ['bisogni', 'Bisogni rosa prima'],
  ['eta', 'Più giovani'],
  ['nome', 'Nome'],
];

export function sortDraftProspects(entries, sort = 'stima') {
  const byName = (a, b) => a.prospect.name.localeCompare(b.prospect.name, 'it');
  const potentialMid = (entry) => (entry.estimate.potentialMin + entry.estimate.potentialMax) / 2;
  const sorters = {
    stima: (a, b) => b.estimate.overall - a.estimate.overall
      || potentialMid(b) - potentialMid(a) || byName(a, b),
    potenziale: (a, b) => potentialMid(b) - potentialMid(a)
      || b.estimate.overall - a.estimate.overall || byName(a, b),
    bisogni: (a, b) => (b.need ?? 0) - (a.need ?? 0)
      || b.estimate.overall - a.estimate.overall || byName(a, b),
    eta: (a, b) => a.prospect.age - b.prospect.age
      || b.estimate.overall - a.estimate.overall || byName(a, b),
    nome: byName,
  };
  return [...entries].sort(sorters[sort] ?? sorters.stima);
}

// Vista draft ricordata nella sessione (filtri, ordinamento e
// lista personale con la stella): dopo ogni scelta, anche CPU
// simulate, si ritrova tutto come lo si era lasciato.
const draftViews = new Map();
function draftView(year) {
  if (!draftViews.has(year)) {
    draftViews.set(year, {
      role: 'Tutti', sort: 'stima',
      needsOnly: false, shortlistOnly: false, shortlist: new Set(),
    });
  }
  return draftViews.get(year);
}

// Riepilogo dell'ultimo draft completato, mostrato quando il
// draft non è attivo. La squadra è quella che ha effettuato la
// scelta; ruolo, overall e valore sono invece quelli attuali del
// giocatore, cercato in rosa, practice squad e free agency. Se
// non è più nel gioco (ritirato o rimosso), il valore resta "—"
// invece di riproporre un numero vecchio come fosse attuale.
export function previousDraftRows(state) {
  const picks = (state?.draft?.picks ?? [])
    .filter((pick) => pick.prospectId)
    .sort((a, b) => (a.overallPick ?? 0) - (b.overallPick ?? 0));
  if (!picks.length) return [];
  const teamsById = new Map((state.teams ?? []).map((team) => [team.id, team]));
  const prospectsById = new Map(
    (state.draft.prospects ?? []).map((prospect) => [prospect.id, prospect]));
  const currentById = new Map();
  for (const team of state.teams ?? []) {
    for (const player of team.roster ?? []) currentById.set(player.id, player);
    for (const player of team.practiceSquad ?? []) currentById.set(player.id, player);
  }
  for (const player of state.freeAgents ?? []) currentById.set(player.id, player);
  return picks.map((pick) => {
    const player = currentById.get(pick.prospectId) ?? null;
    const prospect = prospectsById.get(pick.prospectId) ?? null;
    return {
      overallPick: pick.overallPick,
      round: pick.round,
      team: teamsById.get(pick.ownerTeamId) ?? null,
      teamId: pick.ownerTeamId,
      playerId: pick.prospectId,
      playerName: player?.name ?? pick.prospectName ?? prospect?.name ?? 'Giocatore',
      role: player?.role ?? prospect?.role ?? '—',
      overall: player?.overall ?? null,
      currentValue: player ? playerTradeValue(player, state) : null,
      isUserTeam: pick.ownerTeamId === state.userTeamId,
    };
  });
}

function previousDraftSummary(state) {
  const rows = previousDraftRows(state);
  const card = el('section', 'card previous-draft-card');
  if (!rows.length) {
    card.append(
      el('h4', null, 'Draft precedente'),
      el('p', 'muted',
        'Nessun draft completato in questa carriera: il riepilogo delle scelte apparirà qui dopo il primo draft.'),
    );
    return card;
  }
  const year = state.draft.year ?? state.season;
  const heading = el('div', 'previous-draft-heading');
  heading.append(
    el('h4', null, `Draft ${year} · scelte effettuate`),
    el('span', 'previous-draft-count', `${rows.length} scelte · 7 round`),
  );
  card.append(
    heading,
    el('p', 'muted previous-draft-note',
      'Squadra che ha effettuato la scelta, con logo. Valore attuale = valore di mercato del giocatore oggi, sulla stessa scala degli scambi.'),
  );

  const filters = el('div', 'chip-group previous-draft-filters');
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', 'Filtra le scelte per round');
  const scroll = el('div', 'previous-draft-scroll');
  scroll.tabIndex = 0;
  scroll.setAttribute('aria-label', `Tabella scelte draft ${year}`);
  const table = el('table', 'previous-draft-table');
  const caption = el('caption', null,
    `Scelte del draft ${year}: numero, round, squadra, giocatore, ruolo, overall e valore attuale`);
  const thead = el('thead');
  const headRow = el('tr');
  for (const [label, className] of [
    ['#', 'numeric'], ['Round', 'numeric'], ['Squadra', null],
    ['Giocatore', null], ['Ruolo', 'center'], ['Overall', 'numeric'],
    ['Valore attuale', 'numeric'],
  ]) {
    const th = el('th', className, label);
    th.scope = 'col';
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = el('tbody');
  table.append(caption, thead, tbody);
  scroll.append(table);

  const formatValue = (value) => value === null ? '—'
    : value.toLocaleString(currentLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  function renderRows(round = 0) {
    tbody.replaceChildren();
    const visible = round ? rows.filter((row) => row.round === round) : rows;
    for (const row of visible) {
      const tr = el('tr', row.isUserTeam ? 'is-user-team' : null);
      const pickCell = el('td', 'numeric previous-draft-pick', String(row.overallPick));
      pickCell.dataset.round = `R${row.round}`;
      tr.append(pickCell, el('td', 'numeric', String(row.round)));
      const teamCell = el('td', 'previous-draft-team');
      if (row.team) {
        const link = el('a', 'previous-draft-team-link');
        link.href = `#/squadra/${encodeURIComponent(row.team.id)}`;
        link.setAttribute('aria-label',
          `Apri la rosa di ${row.team.city} ${row.team.name}`.trim());
        link.append(teamBadge(row.team));
        teamCell.append(link);
      } else {
        teamCell.textContent = teamLabel(state, row.teamId);
      }
      const playerCell = el('td', 'previous-draft-player');
      if (row.currentValue !== null) {
        const link = el('a', null, row.playerName);
        link.href = `#/giocatore/${encodeURIComponent(row.playerId)}`;
        playerCell.append(link);
      } else {
        playerCell.append(el('span', null, row.playerName));
        playerCell.append(el('small', null, 'non più in lega'));
      }
      tr.append(
        teamCell,
        playerCell,
        el('td', 'center previous-draft-role', row.role),
        el('td', 'numeric', row.overall === null ? '—' : String(row.overall)),
        el('td', 'numeric previous-draft-value', formatValue(row.currentValue)),
      );
      tbody.append(tr);
    }
  }

  for (const round of [0, 1, 2, 3, 4, 5, 6, 7]) {
    const count = round ? rows.filter((row) => row.round === round).length : rows.length;
    const button = el('button', 'chip market-chip previous-draft-filter',
      round ? `Round ${round} (${count})` : `Tutti (${count})`);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(round === 0));
    button.addEventListener('click', () => {
      filters.querySelectorAll('.previous-draft-filter').forEach((chip) => {
        chip.setAttribute('aria-pressed', String(chip === button));
      });
      renderRows(round);
      scroll.scrollTop = 0;
    });
    filters.append(button);
  }
  renderRows();
  card.append(filters, scroll);
  return card;
}

function draftPanel(ctx, team, refresh, status) {
  const state = ctx.state;
  const wrap = el('div', 'management-panel');
  if (state.phase !== 'offseason-draft' || !state.draft) {
    const card = el('section', 'card');
    card.append(
      el('h4', null, 'Draft'),
      el('p', null, 'Ordine inverso alla classifica, scouting imperfetto secondo il livello del tuo scout, contratti rookie 5/4/3/2 anni per round, indicizzati al cap. Bust e steal sono possibili: la stima non è il talento vero.'),
      el('p', 'muted', 'Le tue scelte future e le protezioni top-3 sono nella tab Scelte.'),
    );
    wrap.append(card, previousDraftSummary(state));
    return wrap;
  }
  const pick = currentDraftPick(state);
  const info = el('section', 'card');
  info.append(el('h4', null, pick
    ? `Scelta n. ${pick.overallPick} · round ${pick.round} · tocca a ${teamLabel(state, pick.ownerTeamId)}`
    : 'Draft completato'));
  info.append(el('p', 'muted', pick?.ownerTeamId === team.id
    ? 'È la tua scelta: tocca Scegli sul prospetto che vuoi. Le stime sono del tuo scout.'
    : 'Scelta CPU: usa “Simula fino alla tua scelta” in alto.'));
  const ownPicksLeft = state.draft.picks
    .filter((item) => item.ownerTeamId === team.id && !item.prospectId);
  if (ownPicksLeft.length) {
    info.append(el('p', null,
      `Tue scelte rimaste: ${ownPicksLeft.length} · prossima n. ${ownPicksLeft[0].overallPick} (round ${ownPicksLeft[0].round})`));
  }
  const made = state.draft.picks.filter((item) => item.prospectId);
  if (made.length) {
    info.append(el('p', null, `Ultime scelte: ${made.slice(-4).map((item) => `${item.overallPick}. ${item.prospectName} (${teamLabel(state, item.ownerTeamId)})`).join(' · ')}`));
    const { dialog, close } = listDialog(`Tutte le scelte draft ${state.draft.year}`, (body) => {
      const list = el('ol', 'compact-list market-scroll-list');
      for (const item of state.draft.picks) {
        list.append(el('li', null, item.prospectId
          ? `${item.prospectName} — ${teamLabel(state, item.ownerTeamId)} (round ${item.round})`
          : `Da scegliere — ${teamLabel(state, item.ownerTeamId)} (round ${item.round})`));
      }
      body.append(list);
    });
    const detail = el('button', 'button', 'Dettaglio scelte');
    detail.type = 'button';
    detail.setAttribute('aria-haspopup', 'dialog');
    detail.addEventListener('click', () => { dialog.showModal(); close.focus(); });
    dialog.addEventListener('close', () => detail.focus());
    info.append(detail, dialog);
  }
  wrap.append(info);

  const view = draftView(state.draft.year);
  const needs = rosterRoleNeeds(team);
  const roleStatus = rosterRoleStatus(team);
  const undrafted = state.draft.prospects.filter((prospect) => !prospect.draftedBy);
  const listWrap = el('div', 'market-list market-scroll-list');
  listWrap.setAttribute('aria-label', 'Prospetti disponibili');
  const resultCount = el('p', 'muted market-result-count');
  function renderList() {
    const scrollTop = listWrap.scrollTop;
    listWrap.replaceChildren();
    const entries = sortDraftProspects(undrafted
      .filter((prospect) => view.role === 'Tutti' || prospect.role === view.role)
      .filter((prospect) => !view.needsOnly || needs[prospect.role] > 0)
      .filter((prospect) => !view.shortlistOnly || view.shortlist.has(prospect.id))
      .map((prospect) => ({
        prospect,
        estimate: scoutEstimate(state, team, prospect),
        need: needs[prospect.role] ?? 0,
      })), view.sort);
    resultCount.textContent = `${entries.length} prospetti disponibili`
      + (view.role !== 'Tutti' ? ` · ruolo ${view.role}` : '')
      + (view.shortlist.size ? ` · ${view.shortlist.size} nella tua lista` : '');
    // Il conteggio sul toggle segue le stelle messe/tolte.
    const toggle = wrap.querySelector('[data-shortlist-toggle="true"]');
    if (toggle) toggle.textContent = `Solo la mia lista (${view.shortlist.size})`;
    if (!entries.length) {
      listWrap.append(el('p', 'muted',
        'Nessun prospetto con questi filtri. Azzera i filtri per rivederli tutti.'));
    }
    for (const { prospect, estimate } of entries) {
      const row = el('article', 'card market-row');
      const text = el('div', 'market-row-text');
      const title = el('strong', null,
        `${prospect.name} · ${prospect.role} · ${prospect.age} anni`);
      const badge = needBadge(roleStatus, prospect.role);
      if (badge) title.append(badge);
      if (view.shortlist.has(prospect.id)) {
        title.append(el('span', 'shortlist-badge', '★ In lista'));
      }
      text.append(
        title,
        el('small', null, `${estimate.grade} · stima ${estimate.min}–${estimate.max} · potenziale ${estimate.potentialMin}–${estimate.potentialMax} · ${prospect.college} · ${prospect.traitHint} · ${prospect.personality}`),
      );
      const choose = el('button', 'button primary market-row-action', 'Scegli');
      choose.type = 'button';
      choose.disabled = pick?.ownerTeamId !== team.id;
      choose.setAttribute('aria-label', `Scegli ${prospect.name} al draft`);
      choose.addEventListener('click', () => {
        const complete = (result) => {
          simulateDraftUntilUser(state);
          const message = `${prospect.name} è tuo: contratto rookie ${result.player.contract.yearsLeft} anni a ${formatMoney(result.player.contract.salary)}/anno indicizzato al cap.`
            + (result.cutPlayer ? ` Tagliato ${result.cutPlayer.name} (${result.cutPlayer.role}) per fare posto.` : '');
          refresh(message);
          presentSigning(team, result.player, state.season, {
            title: `Scelta draft: ${result.player.name}`,
            detail: message,
          });
        };
        const result = makeDraftPick(state, prospect.id);
        if (result.ok) { complete(result); return; }
        if (!result.needsCut) { status.textContent = result.reason; return; }
        // Rosa a 60: il taglio lo sceglie l'utente, mai automatico.
        const { dialog, close } = listDialog(
          `Rosa a 60: chi tagli per ${prospect.name}?`, (body) => {
            body.append(el('p', 'muted',
              'La rosa è piena (60). Scegli chi tagliare per fare posto alla scelta: '
              + 'diventerà free agent. Chiudi per annullare e non scegliere ora.'));
            // Anteprima divisa del prospetto (numero assegnato alla
            // scelta): solo vetrina, la decisione resta il taglio.
            const preview = marketKitStrip(team, { ...prospect, number: '' }, state.season);
            if (preview) body.append(preview);
            const list = el('div', 'market-list market-scroll-list draft-cut-list');
            for (const candidate of result.candidates) {
              const quote = buyoutQuote(state, team, candidate);
              const row = el('article', 'card market-row');
              const text = el('div', 'market-row-text');
              text.append(
                el('strong', null, `${candidate.name} · ${candidate.role} · ${candidate.age} anni`),
                el('small', null, `Overall ${candidate.overall} · ${formatMoney(candidate.contract?.salary ?? 0)}/anno · `
                  + `${candidate.contract?.yearsLeft ?? 0} anni · buyout ${formatMoney(quote.cash)} · dead cap ${formatMoney(quote.currentDead)} · `
                  + `variazione spazio cap ${formatSignedMoney(quote.capSpaceDelta)}`),
              );
              const cut = el('button', 'button market-row-action', 'Taglia e scegli');
              cut.type = 'button';
              cut.setAttribute('aria-label', `Taglia ${candidate.name} e scegli ${prospect.name}`);
              cut.addEventListener('click', () => {
                const picked = makeDraftPick(state, prospect.id, candidate.id);
                dialog.close();
                if (!picked.ok) { status.textContent = picked.reason; return; }
                complete(picked);
              });
              row.append(text, cut);
              list.append(row);
            }
            body.append(list);
          });
        wrap.append(dialog);
        dialog.addEventListener('close', () => { dialog.remove(); choose.focus(); });
        dialog.showModal();
        close.focus();
      });
      const star = el('button', 'button market-star-button',
        view.shortlist.has(prospect.id) ? '★' : '☆');
      star.type = 'button';
      star.setAttribute('aria-pressed', String(view.shortlist.has(prospect.id)));
      star.setAttribute('aria-label', view.shortlist.has(prospect.id)
        ? `Togli ${prospect.name} dalla tua lista`
        : `Aggiungi ${prospect.name} alla tua lista`);
      star.title = 'Lista personale';
      star.addEventListener('click', () => {
        if (view.shortlist.has(prospect.id)) view.shortlist.delete(prospect.id);
        else view.shortlist.add(prospect.id);
        renderList();
      });
      const actions = el('div', 'action-row market-row-actions market-draft-actions');
      actions.append(star, choose);
      row.append(text, actions);
      listWrap.append(row);
    }
    listWrap.scrollTop = scrollTop;
  }
  const filters = el('div', 'market-filters');
  const chips = roleChips((role) => { view.role = role; renderList(); },
    { counts: roleCounts(undrafted), current: view.role });
  filters.append(chips);
  const controls = el('div', 'market-sort-controls');
  controls.append(sortSelect('Ordina prospetti', DRAFT_SORT_OPTIONS, view.sort,
    (value) => { view.sort = value; renderList(); }));
  controls.append(toggleChip('Solo bisogni rosa', view.needsOnly,
    (next) => { view.needsOnly = next; renderList(); }));
  const shortlistToggle = toggleChip(`Solo la mia lista (${view.shortlist.size})`,
    view.shortlistOnly, (next) => { view.shortlistOnly = next; renderList(); });
  shortlistToggle.dataset.shortlistToggle = 'true';
  controls.append(shortlistToggle);
  const reset = el('button', 'chip market-chip market-reset-chip', 'Azzera filtri');
  reset.type = 'button';
  reset.addEventListener('click', () => {
    Object.assign(view, {
      role: 'Tutti', sort: 'stima', needsOnly: false, shortlistOnly: false,
    });
    refresh('Filtri draft azzerati. La tua lista personale resta.');
  });
  controls.append(reset);
  filters.append(controls);
  wrap.append(needsSummary(team, (role) => {
    view.role = role;
    chips.setRole(role);
    renderList();
  }), filters, resultCount, listWrap);
  renderList();
  return wrap;
}

function freeAgencyPanel(ctx, team, refresh, status) {
  const state = ctx.state;
  const wrap = el('div', 'management-panel');
  if (state.phase !== 'offseason-free-agency') {
    const card = el('section', 'card');
    card.append(
      el('h4', null, 'Free agency'),
      el('p', null, 'Una sola finestra in offseason per firmare in rosa: contratti scaduti, undrafted e veterani liberi, fino a 60 giocatori. Niente seconda finestra.'),
    );
    if (IN_SEASON_PHASES.includes(state.phase) || state.phase === 'preseason') {
      card.append(el('p', null,
        `Durante la stagione puoi comunque firmare free agent in practice squad (max ${PRACTICE_SQUAD_LIMIT}), promuoverli tagliando un giocatore di rosa, decidere sulle offerte CPU con indennizzo e offrire tu l'indennizzo per le practice avversarie: tutto nella tab Rosa e practice.`));
      const go = el('button', 'button primary', 'Vai a Rosa e practice');
      go.type = 'button';
      go.addEventListener('click', () => {
        document.querySelectorAll('.market-tabs .box-tab').forEach((tab) => {
          if (tab.textContent === 'Rosa e practice') tab.click();
        });
      });
      card.append(go);
    }
    wrap.append(card);
    return wrap;
  }
  const view = freeAgentView('free-agency');
  const needs = rosterRoleNeeds(team);
  const roleStatus = rosterRoleStatus(team);
  const capSpace = financeSummary(state, team).capSpace;
  const yearsWrap = el('div', 'chip-group');
  yearsWrap.setAttribute('role', 'group');
  yearsWrap.setAttribute('aria-label', 'Durata contratto');
  for (const value of [1, 2, 3, 4, 5, 6]) {
    const button = el('button', 'chip market-chip', `${value} ${value === 1 ? 'anno' : 'anni'}`);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(value === view.years));
    button.addEventListener('click', () => {
      view.years = value;
      yearsWrap.querySelectorAll('.market-chip').forEach((chip) => {
        chip.setAttribute('aria-pressed', String(chip === button));
      });
      renderList();
    });
    yearsWrap.append(button);
  }
  wrap.append(el('p', 'muted',
    `Durata contratto per le prossime firme (spazio cap ${formatMoney(capSpace)}; massimo per età/overall, stipendio indicizzato al cap):`),
  yearsWrap);

  const listWrap = el('div', 'market-list market-scroll-list');
  listWrap.setAttribute('aria-label', 'Free agent disponibili');
  const resultCount = el('p', 'muted market-result-count');
  function renderList() {
    const scrollTop = listWrap.scrollTop;
    listWrap.replaceChildren();
    const costOf = (player) => effectiveFreeAgentAskingPrice(player, state, view.years);
    // Badge e filtro sulla verifica reale di signFreeAgent:
    // asking sopra lo spazio può stare entro cap (regola dei 53).
    const withinCap = (player) => freeAgentWithinCap(state, team, costOf(player));
    const available = sortFreeAgents(
      filterFreeAgents(state.freeAgents, view, needs, costOf, withinCap),
      view.sort, costOf);
    resultCount.textContent = `${available.length} free agent`
      + (view.role !== 'Tutti' ? ` · ruolo ${view.role}` : '')
      + (view.rookieOnly ? ' · solo rookie' : '')
      + (view.needsOnly ? ' · solo bisogni rosa' : '')
      + (view.affordableOnly ? ' · entro spazio cap' : '');
    if (!available.length) {
      listWrap.append(el('p', 'muted',
        'Nessun free agent con questi filtri. Azzera i filtri per rivederli tutti.'));
    }
    for (const player of available) {
      const asking = costOf(player);
      const row = el('article', 'card market-row');
      const text = el('div', 'market-row-text');
      const title = freeAgentNameLine(player);
      const badge = needBadge(roleStatus, player.role);
      if (badge) title.append(badge);
      if (capSpace !== null) {
        const within = withinCap(player);
        title.append(el('span',
          within ? 'cap-badge is-ok' : 'cap-badge is-over',
          within ? 'Entro cap' : 'Oltre spazio cap'));
      }
      text.append(
        title,
        el('small', null, `Potenziale ${player.potential} · ${player.personality} · chiede ${formatMoney(asking)}/anno indicizzato · anticipo ${formatMoney(Math.round(asking * FREE_AGENT_SIGNING_BONUS_RATE * 100) / 100)} dentro lo stipendio`),
      );
      const sign = el('button', 'button primary market-row-action', 'Firma');
      sign.type = 'button';
      sign.disabled = team.roster.length >= PRESEASON_LIMIT;
      sign.setAttribute('aria-label', `Firma ${player.name}`);
      sign.addEventListener('click', () => {
        const result = signFreeAgent(state, team.id, player.id, view.years);
        if (!result.ok) { status.textContent = result.reason; return; }
        const message = `${player.name} firmato: ${result.player.contract.yearsLeft} anni a ${formatMoney(result.salary)}/anno indicizzato al cap. Rosa a ${team.roster.length}.`;
        refresh(message);
        presentSigning(team, player, state.season, {
          title: `Firma free agency: ${player.name}`,
          detail: message,
        });
      });
      row.append(text, sign);
      listWrap.append(row);
    }
    listWrap.scrollTop = scrollTop;
  }
  const filters = el('div', 'market-filters');
  const chips = roleChips((role) => { view.role = role; renderList(); },
    { counts: roleCounts(state.freeAgents), current: view.role });
  filters.append(chips);
  filters.append(freeAgentSortControls(view,
    state.freeAgents.filter(isRookieFreeAgent).length,
    (reset) => { if (reset) refresh('Filtri free agency azzerati.'); else renderList(); },
    { capFilter: true }));
  wrap.append(needsSummary(team, (role) => {
    view.role = role;
    chips.setRole(role);
    renderList();
  }), filters, resultCount, listWrap);
  renderList();
  return wrap;
}

// Ricerca scambi per ruolo in tutta la lega: tutti i giocatori
// delle altre 31 squadre (mai la propria rosa), filtrati per ruolo
// e testo (nome o squadra) e ordinati come nelle colonne del
// builder. Funzione pura esportata per i test: la UI la usa così
// com'è, senza una seconda logica di filtro/ordinamento.
export function tradeRoleSearchResults(state, { role = 'Tutti', query = '', sort = 'valore' } = {}) {
  const needle = String(query).trim().toLowerCase();
  const byValue = (a, b) => b.value - a.value
    || b.player.overall - a.player.overall
    || a.player.name.localeCompare(b.player.name);
  const sorters = {
    valore: byValue,
    overall: (a, b) => b.player.overall - a.player.overall || byValue(a, b),
    eta: (a, b) => a.player.age - b.player.age || byValue(a, b),
    stipendio: (a, b) => (a.player.contract?.salary ?? 0) - (b.player.contract?.salary ?? 0)
      || byValue(a, b),
    contratto: (a, b) => (a.player.contract?.yearsLeft ?? 0) - (b.player.contract?.yearsLeft ?? 0)
      || byValue(a, b),
    nome: (a, b) => a.player.name.localeCompare(b.player.name),
  };
  const results = [];
  for (const owner of state.teams) {
    if (owner.isUser) continue;
    for (const player of owner.roster) {
      if (role !== 'Tutti' && player.role !== role) continue;
      if (needle && !`${player.name} ${player.role} ${owner.city} ${owner.name}`
        .toLowerCase().includes(needle)) continue;
      results.push({ player, team: owner, value: playerTradeValue(player, state) });
    }
  }
  return results.sort(sorters[sort] ?? sorters.valore);
}

// Stato in formazione del giocatore in un'offerta ricevuta: da
// cellulare, senza aprire Rosa/Formazione, si deve capire subito se
// chi ti chiedono è un tuo titolare o una riserva (e simmetricamente
// se chi ricevi è titolare da loro). Titolare = slot scelto in
// depthChart (la stessa fonte di Rosa, scheda giocatore e motore);
// riserva = posizione nel ruolo in rosa per valore effettivo.
export function offerPlayerStatus(owner, player, { own = false } = {}) {
  if (!owner || !player) return null;
  const where = own ? 'tuo' : 'da loro';
  if (starterIds(owner).has(player.id)) {
    const slot = (owner.depthChart?.[player.role] ?? []).indexOf(player.id);
    return {
      starter: true,
      label: `★ Titolare ${where}${slot >= 0 ? ` · ${player.role}${slot + 1}` : ''}`,
    };
  }
  const rank = sortedByRole(owner, player.role)
    .findIndex((candidate) => candidate.id === player.id);
  return {
    starter: false,
    label: `Riserva ${where}${rank >= 0 ? ` · ${rank + 1}° ${player.role} in rosa` : ''}`,
  };
}

function tradesPanel(ctx, team, refresh, status) {
  const state = ctx.state;
  const wrap = el('div', 'management-panel');
  const offers = generateTradeOffers(state);
  const playerById = (id) => state.teams.flatMap((item) => item.roster)
    .find((player) => player.id === id) ?? null;
  const ownerByPlayerId = (id) => state.teams
    .find((item) => item.roster.some((player) => player.id === id)) ?? null;
  const pickById = (id) => state.market.picks.find((pick) => pick.id === id) ?? null;
  // Scelte sempre in ordine leggibile: anno, round, valore.
  const sortedPicks = (picks) => [...picks].sort((a, b) =>
    a.year - b.year || a.round - b.round || pickValue(state, b) - pickValue(state, a));
  // Offerta ricevuta a righe: cosa ricevi e cosa dai, un giocatore
  // o una scelta per riga col suo valore, totale per lato. La riga
  // unica di testo costringeva a rileggere tutto per capire il pacchetto.
  // Come in Proponi (renderPackage): il totale è quello valutato dal
  // motore, sconto consolidamento sugli asset e salario trattenuto a
  // valore pieno, quindi somma piena e sconto restano visibili e le
  // righe sommano sempre al totale mostrato.
  function offerSide(title, total, playerIds, pickIds, retainedPct = 0, own = false) {
    const side = el('section', 'market-offer-side');
    const heading = el('div', 'market-offer-side-heading');
    heading.append(el('h6', null, title),
      el('strong', null, total != null ? String(total) : ''));
    side.append(heading);
    const list = el('ul', 'market-offer-items');
    let rawTotal = 0;
    for (const id of playerIds ?? []) {
      const player = playerById(id);
      if (!player) continue;
      // Con state, come nel motore: senza, contratti ristrutturati e
      // gradini economia darebbero un valore diverso da quello totale.
      const value = playerTradeValue(player, state);
      rawTotal += value;
      const row = el('li', 'market-offer-item');
      const playerText = el('span', 'market-offer-player');
      playerText.append(el('span', null,
        `${player.name} · ${player.role} ${player.overall}`));
      const status = offerPlayerStatus(ownerByPlayerId(id), player, { own });
      if (status) {
        playerText.append(el('small',
          `market-offer-status${status.starter ? ' is-starter' : ''}`,
          status.label));
      }
      row.append(playerText, el('strong', null, String(value)));
      list.append(row);
      if (retainedPct) {
        const plan = retainedSalaryPlan(state, player, retainedPct);
        rawTotal += plan.valueBonus;
        const retainedRow = el('li', 'market-offer-item');
        retainedRow.append(
          el('span', null, `Salario trattenuto ${Math.round(retainedPct * 100)}% (${formatMoney(plan.annual)}/anno)`),
          el('strong', null, String(plan.valueBonus)),
        );
        list.append(retainedRow);
        retainedPct = 0;
      }
    }
    const picks = sortedPicks((pickIds ?? []).map(pickById).filter(Boolean));
    for (const pick of picks) {
      const value = pickValue(state, pick);
      rawTotal += value;
      const row = el('li', 'market-offer-item');
      row.append(
        el('span', null, pickLabel(state, pick)),
        el('strong', null, String(value)),
      );
      list.append(row);
    }
    if (!list.children.length) {
      list.append(el('li', 'market-offer-item muted', 'Niente'));
    }
    const discount = total != null
      ? Math.round((rawTotal - total) * 10) / 10 : 0;
    if (discount >= 0.1) {
      const row = el('li', 'market-offer-item market-offer-discount');
      row.append(
        el('span', null, `Somma piena ${Math.round(rawTotal * 10) / 10} · sconto consolidamento`),
        el('strong', null, `−${discount}`),
      );
      list.append(row);
    }
    side.append(list);
    return side;
  }
  function offerLines(offer) {
    const lines = [`${teamLabel(state, offer.fromTeamId)} offre:`];
    for (const id of offer.receivePlayerIds ?? []) {
      const player = playerById(id);
      if (player) {
        const status = offerPlayerStatus(ownerByPlayerId(id), player);
        lines.push(`· ${player.name} (${player.role} ${player.overall}${status ? `, ${status.label}` : ''})`);
      }
    }
    for (const pick of sortedPicks((offer.receivePickIds ?? []).map(pickById).filter(Boolean))) {
      lines.push(`· ${pickLabel(state, pick)}`);
    }
    lines.push('In cambio di:');
    for (const id of offer.givePlayerIds ?? []) {
      const player = playerById(id);
      if (player) {
        const status = offerPlayerStatus(ownerByPlayerId(id), player, { own: true });
        lines.push(`· ${player.name} (${player.role} ${player.overall}${status ? `, ${status.label}` : ''})`);
      }
    }
    for (const pick of sortedPicks((offer.givePickIds ?? []).map(pickById).filter(Boolean))) {
      lines.push(`· ${pickLabel(state, pick)}`);
    }
    return lines.join('\n');
  }
  let offersCard = null;
  if (offers.length) {
    offersCard = el('section', 'card');
    offersCard.append(el('h4', null, 'Offerte'));
    const grid = el('div', 'management-grid');
    for (const offer of offers) {
      const card = el('section', 'card market-offer');
      card.append(el('h5', 'market-offer-team',
        `${teamLabel(state, offer.fromTeamId)} ti offre`));
      const sides = el('div', 'market-offer-sides');
      sides.append(
        offerSide('Ricevi', offer.offerValue, offer.receivePlayerIds, offer.receivePickIds,
          offer.retainedReceivePct ?? 0),
        offerSide('Dai', offer.targetValue, offer.givePlayerIds, offer.givePickIds, 0, true),
      );
      card.append(sides);
      const releaseNote = offer.summary?.match(/\(([^)]*taglierebbe[^)]*)\)\.?$/)?.[1];
      if (releaseNote) card.append(el('p', 'muted market-offer-note', releaseNote));
      if (offer.offerValue != null && offer.targetValue != null) {
        const diff = Math.round((offer.offerValue - offer.targetValue) * 10) / 10;
        card.append(el('p', 'muted market-offer-note',
          diff >= 0 ? `+${diff} a tuo favore` : `${diff} a tuo sfavore`));
      }
      if (offer.retainedReceivePct) {
        card.append(el('p', 'muted market-offer-note',
          `${teamLabel(state, offer.fromTeamId)} trattiene il ${Math.round(offer.retainedReceivePct * 100)}% dello stipendio del giocatore che ricevi: cap hit ridotto, dead cap e cash a carico loro.`));
      }
      if (!offer.receivePlayerIds?.length) {
        card.append(el('p', 'muted',
          `Sole scelte: resteresti a ${team.roster.length - 1} in rosa, poi firma un free agent o promuovi dalla practice squad.`));
      }
      card.append(el('p', 'muted market-offer-note', offer.expiresDate ? `Scade ${formatDateShort(offer.expiresDate)}` : 'Offerta senza scadenza registrata'));
      const actions = el('div', 'action-row');
      const accept = el('button', 'button primary', 'Accetta');
      accept.type = 'button';
      accept.setAttribute('aria-label', `Accetta offerta: ${offer.summary}`);
      accept.addEventListener('click', async () => {
        if (!await showConfirmDialog({
          title: 'Accettare questa offerta?',
          message: offerLines(offer),
          confirmLabel: 'Accetta offerta',
          opener: accept,
        })) return;
        const result = executeTrade(state, {
          fromTeamId: team.id, toTeamId: offer.fromTeamId,
          givePlayerIds: offer.givePlayerIds, receivePlayerIds: offer.receivePlayerIds,
          givePickIds: offer.givePickIds, receivePickIds: offer.receivePickIds,
          retainedReceivePct: offer.retainedReceivePct ?? 0,
        }, { force: true });
        if (!result.ok) { status.textContent = result.reason; return; }
        state.market.tradeOffers = state.market.tradeOffers.filter((item) => item.id !== offer.id);
        refresh('Offerta accettata: scambio concluso.');
      });
      const reject = el('button', 'button', 'Rifiuta');
      reject.type = 'button';
      reject.setAttribute('aria-label', `Rifiuta offerta: ${offer.summary}`);
      reject.addEventListener('click', () => {
        state.market.tradeOffers = state.market.tradeOffers.filter((item) => item.id !== offer.id);
        refresh('Offerta rifiutata.');
      });
      actions.append(accept, reject);
      if (offer.givePlayerIds?.length && offer.receivePlayerIds?.length) {
        actions.append(compareButton(ctx, offer.givePlayerIds[0], offer.receivePlayerIds[0],
          'Confronta'));
      }
      card.append(actions);
      grid.append(card);
    }
    offersCard.append(grid);
  }

  const builder = el('section', 'card trade-builder');
  builder.append(el('h4', null, 'Proponi'));
  const builderIntro = el('p', 'muted label-with-info');
  builderIntro.append(el('span', null,
    'Un giocatore per parte (facoltativo) più scelte: anche giocatore per sole scelte. '
    + 'Base quasi alla pari: basta offrire il 99% del valore chiesto, salvo premi o sconti dichiarati. I pacchetti con più asset hanno uno sconto consolidamento dichiarato nel riepilogo. Puoi trattenere parte di uno stipendio o chiedere che lo trattengano loro: vale punti di scambio e lascia dead cap a chi trattiene.'),
    infoTooltip('Protezione scelte',
      'Protezione top-3 solo su una 1ª scelta futura: se cade nelle prime 3 resta a chi l’ha ceduta e l’altra riceve la 1ª dell’anno dopo senza protezione.'));
  builder.append(builderIntro);
  // Passi mobile Proponi: 1 squadra, 2 Tu dai, 3 Loro danno,
  // 4 riepilogo. Su desktop i passi sono nascosti e tutto resta
  // visibile come prima (mobile.css).
  builder.dataset.step = '1';
  const stepNav = el('div', 'trade-step-nav');
  stepNav.setAttribute('role', 'group');
  stepNav.setAttribute('aria-label', 'Passi proposta scambio');
  const stepButtons = [];
  function setTradeStep(step) {
    builder.dataset.step = step;
    for (const item of stepButtons) {
      item.setAttribute('aria-pressed', String(item.dataset.step === step));
    }
    builder.scrollIntoView({ block: 'start' });
  }
  for (const [step, label] of [['1', '1 · Ruolo/Squadra'], ['2', '2 · Tu dai'], ['3', '3 · Loro danno'], ['4', '4 · Riepilogo']]) {
    const button = el('button', 'chip trade-step-button', label);
    button.type = 'button';
    button.dataset.step = step;
    button.setAttribute('aria-pressed', String(step === '1'));
    button.addEventListener('click', () => setTradeStep(step));
    stepButtons.push(button);
    stepNav.append(button);
  }
  builder.append(stepNav);

  const cpuTeams = state.teams.filter((candidate) => !candidate.isUser);
  let cpu = cpuTeams[0];
  let givePlayerId = null;
  let receivePlayerId = null;
  const givePickIds = new Set();
  const receivePickIds = new Set();
  let protectGive = false;
  let protectReceive = false;
  let retainedGivePct = 0;
  let retainedReceivePct = 0;
  const personalityLabel = {
    ricostruzione: 'Ricostruzione', spendacciona: 'Spendacciona',
    difensiva: 'Difensiva', equilibrata: 'Equilibrata',
  };
  // Riferimenti della ricerca per ruolo (costruita più sotto, quando
  // colonne e riepilogo esistono): updateSummary la sincronizza a
  // ogni cambio senza ricostruirla, così filtri, scroll e focus
  // restano dove l'utente li ha lasciati.
  let roleSearchList = null;
  let roleSearchNoticeText = null;
  let roleSearchNext = null;
  function syncTradeRoleSearch() {
    if (!roleSearchList) return;
    roleSearchList.querySelectorAll('.trade-role-row').forEach((row) => {
      row.setAttribute('aria-pressed',
        String(row.dataset.playerId === receivePlayerId && row.dataset.teamId === cpu.id));
    });
    const picked = receivePlayerId ? playerById(receivePlayerId) : null;
    roleSearchNoticeText.textContent = picked
      ? `✓ ${picked.name} è in «Loro danno» (${teamLabel(state, cpu.id)}). `
        + 'Ora componi «Tu dai»: nessuno scambio è stato inviato.'
      : 'Tocca un giocatore per mettere la sua squadra in «Loro danno» con lui già scelto.';
    roleSearchNext.hidden = !picked;
  }

  // Squadra da un menu raggruppato per Conference/Division: 31 chip
  // occupavano mezza pagina e non dicevano nulla sulla squadra.
  const toolbar = el('div', 'trade-toolbar');
  const teamField = el('label', 'trade-team-field');
  teamField.append(el('span', null, 'Squadra con cui scambiare'));
  const teamSelect = el('select', 'trade-team-select');
  teamSelect.setAttribute('aria-label', 'Squadra con cui scambiare');
  const groups = new Map();
  for (const candidate of cpuTeams) {
    const key = `${conferenceLabel(candidate.conference)} ${divisionLabel(candidate.division)}`;
    if (!groups.has(key)) {
      const group = el('optgroup');
      group.label = key;
      groups.set(key, group);
      teamSelect.append(group);
    }
    const option = el('option', null,
      `${teamLabel(state, candidate.id)} · ${candidate.wins ?? 0}-${candidate.losses ?? 0}`
      + `${candidate.ties ? `-${candidate.ties}` : ''}`);
    option.value = candidate.id;
    groups.get(key).append(option);
  }
  teamSelect.value = cpu.id;
  teamField.append(teamSelect);
  const cpuInfo = el('p', 'muted trade-cpu-info');
  toolbar.append(teamField, cpuInfo);
  builder.append(toolbar);

  // Riepilogo pacchetti sempre visibile (sticky in basso): valori,
  // bilancio, verdetto e azioni restano a portata mentre si scorrono
  // le liste, senza dover tornare in fondo alla pagina.
  const summary = el('div', 'trade-summary');
  const giveSummary = el('div', 'trade-package');
  const receiveSummary = el('div', 'trade-package');
  const balance = el('div', 'trade-balance');
  const balanceText = el('strong', 'trade-balance-text', '—');
  const meter = el('div', 'trade-meter');
  meter.setAttribute('aria-hidden', 'true');
  const meterFill = el('span', 'trade-meter-fill');
  meter.append(meterFill);
  const verdict = el('p', 'market-verdict trade-verdict');
  verdict.setAttribute('aria-live', 'polite');
  balance.append(balanceText, meter);
  const retainedControls = el('div', 'trade-retained-controls');
  const retainedFields = {};
  for (const [key, label] of [
    ['give', 'Stipendio che trattieni tu'],
    ['receive', 'Stipendio che trattengono loro'],
  ]) {
    const field = el('label', 'trade-retained-field');
    const caption = el('span', null, label);
    const select = el('select');
    select.setAttribute('aria-label', label);
    for (const pct of [0, 0.25, 0.5, 0.75]) {
      const option = el('option', null, pct ? `${Math.round(pct * 100)}%` : 'Nessuno');
      option.value = String(pct);
      select.append(option);
    }
    select.addEventListener('change', () => {
      if (key === 'give') retainedGivePct = Number(select.value);
      else retainedReceivePct = Number(select.value);
      updateSummary();
    });
    field.append(caption, select);
    retainedControls.append(field);
    retainedFields[key] = { caption, select };
  }
  const summaryGrid = el('div', 'trade-summary-grid');
  summaryGrid.append(giveSummary, balance, receiveSummary);
  const summaryActions = el('div', 'action-row trade-summary-actions');
  const balanceButton = el('button', 'button', 'Pareggia con una scelta');
  balanceButton.type = 'button';
  const compareSlot = el('span', 'trade-compare-slot');
  const resetButton = el('button', 'button', 'Azzera');
  resetButton.type = 'button';
  const propose = el('button', 'button primary', 'Proponi scambio');
  propose.type = 'button';
  summaryActions.append(balanceButton, compareSlot, resetButton, propose);
  summary.append(summaryGrid, retainedControls, verdict, summaryActions);

  const columns = el('div', 'trade-columns');

  function proposal() {
    const ownFirst = (ids, ownerId) => [...ids].find((id) => {
      const pick = state.market.picks.find((p) => p.id === id);
      return pick?.round === 1 && pick.year > state.season && pick.originalTeamId === ownerId;
    });
    const giveFirst = ownFirst(givePickIds, team.id);
    const receiveFirst = ownFirst(receivePickIds, cpu.id);
    return {
      fromTeamId: team.id, toTeamId: cpu.id,
      givePlayerIds: givePlayerId ? [givePlayerId] : [],
      receivePlayerIds: receivePlayerId ? [receivePlayerId] : [],
      givePickIds: [...givePickIds], receivePickIds: [...receivePickIds],
      protectGivePickId: protectGive ? giveFirst : null,
      protectReceivePickId: protectReceive ? receiveFirst : null,
      retainedGivePct, retainedReceivePct,
    };
  }

  function packageItems(playerId, pickIds, protect, ownerId, retainedPct = 0) {
    const items = [];
    const player = playerId ? playerById(playerId) : null;
    if (player) {
      items.push({
        label: `${player.name} · ${player.role} ${player.overall}`,
        value: playerTradeValue(player, state),
      });
    }
    if (player && retainedPct) {
      const plan = retainedSalaryPlan(state, player, retainedPct);
      items.push({
        label: `Salario trattenuto ${Math.round(retainedPct * 100)}% (${formatMoney(plan.annual)}/anno)`,
        value: plan.valueBonus,
        fullValue: true,
      });
    }
    for (const pick of sortedPicks([...pickIds].map(pickById).filter(Boolean))) {
      const protection = protect && pick.round === 1 && pick.year > state.season
        && pick.originalTeamId === ownerId ? 'top3' : pick.protection ?? null;
      items.push({
        label: pickLabel(state, pick) + (protection === 'top3' ? ' · protetta top-3' : ''),
        value: pickValue(state, { ...pick, protection }),
      });
    }
    return items;
  }

  function renderPackage(box, title, playerId, pickIds, protect, ownerId, retainedPct = 0) {
    const items = packageItems(playerId, pickIds, protect, ownerId, retainedPct);
    // Totale valutato come nel motore: sconto consolidamento sugli
    // asset, salario trattenuto a valore pieno. La somma piena e lo
    // sconto restano visibili, così due totali non sembrano pari
    // quando il verdetto li valuta diversamente.
    const rawTotal = items.reduce((sum, item) => sum + item.value, 0);
    const fullTotal = items.filter((item) => item.fullValue)
      .reduce((sum, item) => sum + item.value, 0);
    const total = Math.round((fullTotal
      + packageTradeValue(items.filter((item) => !item.fullValue).map((item) => item.value))) * 10) / 10;
    const discount = Math.round((rawTotal - total) * 10) / 10;
    const list = el('div', 'trade-package-items');
    if (!items.length) {
      list.append(el('small', 'muted', 'Niente ancora: scegli un giocatore o una scelta.'));
    }
    for (const item of items) {
      const row = el('small', 'trade-package-item');
      row.append(el('span', null, item.label), el('strong', null, String(item.value)));
      list.append(row);
    }
    if (discount >= 0.1) {
      const row = el('small', 'trade-package-item trade-package-discount');
      row.append(
        el('span', null, `Somma piena ${Math.round(rawTotal * 10) / 10} · sconto consolidamento`),
        el('strong', null, `−${discount}`),
      );
      list.append(row);
    }
    box.replaceChildren(
      el('span', 'trade-package-title', title),
      el('strong', 'trade-package-total', items.length ? String(total) : '0'),
      list,
    );
    return total;
  }

  // Aiuto a pareggiare: aggiunge la tua scelta che chiude il divario
  // col minimo eccesso, oppure toglie quella che ti fa strapagare.
  // Ogni candidato viene valutato davvero (cap, limiti, ruoli).
  function balanceAction(evaluation) {
    if (!evaluation.ok) return null;
    if (!evaluation.accepted) {
      // Sottoinsiemi fino a 3 scelte: chiude il divario col minimo
      // eccesso invece di buttare dentro la prima scelta grossa.
      const available = teamPicks(state, team.id)
        .filter((pick) => !givePickIds.has(pick.id))
        .map((pick) => ({ pick, value: pickValue(state, pick) }));
      // Contributo marginale reale: le scelte aggiunte entrano nel
      // pacchetto scontato, non a somma piena.
      const currentItems = packageItems(givePlayerId, givePickIds, protectGive, team.id, retainedGivePct);
      const currentFull = currentItems.filter((item) => item.fullValue)
        .reduce((sum, item) => sum + item.value, 0);
      const currentAssets = currentItems.filter((item) => !item.fullValue).map((item) => item.value);
      const evaluatedWith = (chosen) => Math.round((currentFull
        + packageTradeValue([...currentAssets, ...chosen.map((item) => item.value)])) * 10) / 10;
      const subsets = [];
      const walk = (start, chosen) => {
        if (chosen.length) {
          const evaluated = evaluatedWith(chosen);
          if (evaluated >= evaluation.requiredValue) {
            subsets.push({ chosen: [...chosen], value: evaluated });
          }
        }
        if (chosen.length >= 3) return;
        for (let i = start; i < available.length; i++) {
          chosen.push(available[i]);
          walk(i + 1, chosen);
          chosen.pop();
        }
      };
      walk(0, []);
      subsets.sort((a, b) => (a.value - evaluation.requiredValue)
        - (b.value - evaluation.requiredValue)
        || a.chosen.length - b.chosen.length);
      for (const subset of subsets.slice(0, 24)) {
        const trial = proposal();
        trial.givePickIds = [...trial.givePickIds, ...subset.chosen.map((item) => item.pick.id)];
        if (evaluateTrade(state, trial).accepted) {
          return {
            label: `Pareggia: aggiungi ${subset.chosen.map((item) => pickLabel(state, item.pick)).join(' + ')}`,
            apply: () => { subset.chosen.forEach((item) => givePickIds.add(item.pick.id)); },
          };
        }
      }
      return null;
    }
    const removable = [...givePickIds]
      .map((id) => pickById(id))
      .filter(Boolean)
      .map((pick) => ({ pick, value: pickValue(state, pick) }))
      .sort((a, b) => b.value - a.value);
    for (const { pick } of removable) {
      const trial = proposal();
      trial.givePickIds = trial.givePickIds.filter((id) => id !== pick.id);
      if (!trial.givePickIds.length && !trial.givePlayerIds.length) continue;
      const trialEvaluation = evaluateTrade(state, trial);
      if (trialEvaluation.ok && trialEvaluation.accepted) {
        return {
          label: `Stai strapagando: togli ${pickLabel(state, pick)}`,
          apply: () => { givePickIds.delete(pick.id); },
        };
      }
    }
    return null;
  }

  let currentBalanceAction = null;
  let sideSticky = null;
  function updateSummary() {
    renderPackage(giveSummary, 'Tu dai', givePlayerId, givePickIds, protectGive, team.id, retainedGivePct);
    renderPackage(receiveSummary, `${teamLabel(state, cpu.id)} dà`,
      receivePlayerId, receivePickIds, protectReceive, cpu.id, retainedReceivePct);
    retainedFields.give.caption.textContent = givePlayerId
      ? `Stipendio di ${playerById(givePlayerId)?.name ?? 'giocatore'} che trattieni tu`
      : 'Stipendio che trattieni tu (scegli un giocatore)';
    retainedFields.receive.caption.textContent = receivePlayerId
      ? `Stipendio di ${playerById(receivePlayerId)?.name ?? 'giocatore'} che trattengono loro`
      : 'Stipendio che trattengono loro (scegli un giocatore)';
    retainedFields.give.select.disabled = !givePlayerId;
    retainedFields.receive.select.disabled = !receivePlayerId;
    const evaluation = evaluateTrade(state, proposal());
    const capNote = evaluation.ok && evaluation.capChecks?.from?.cap !== null
      ? ` Spazio cap dopo: tu ${formatMoney(evaluation.capChecks.from.projectedCapSpace)}, loro ${formatMoney(evaluation.capChecks.to.projectedCapSpace)}.`
      : '';
    verdict.textContent = evaluation.ok ? `${evaluation.reason}${capNote}` : evaluation.reason;
    verdict.classList.toggle('is-accepted', Boolean(evaluation.ok && evaluation.accepted));
    if (evaluation.ok && evaluation.requiredValue > 0) {
      const pct = Math.min(100, Math.round((evaluation.giveValue / evaluation.requiredValue) * 100));
      balanceText.textContent = `${evaluation.giveValue} / ${evaluation.requiredValue}`;
      meterFill.style.width = `${pct}%`;
      meterFill.classList.toggle('is-full', evaluation.accepted);
    } else {
      balanceText.textContent = '—';
      meterFill.style.width = '0%';
      meterFill.classList.remove('is-full');
    }
    propose.disabled = !evaluation.ok || !evaluation.accepted;
    if (sideSticky) {
      sideSticky.balance.textContent = balanceText.textContent;
      sideSticky.verdict.textContent = evaluation.ok
        ? (evaluation.accepted ? 'Accetta' : `Mancano ${Math.round((evaluation.requiredValue - evaluation.giveValue) * 10) / 10} punti`)
        : evaluation.reason;
      sideSticky.propose.disabled = propose.disabled;
    }
    currentBalanceAction = balanceAction(evaluation);
    balanceButton.disabled = !currentBalanceAction;
    balanceButton.textContent = currentBalanceAction?.label ?? 'Pareggia con una scelta';
    compareSlot.replaceChildren();
    if (givePlayerId && receivePlayerId) {
      compareSlot.append(compareButton(ctx, givePlayerId, receivePlayerId, 'Confronta i due giocatori affiancati'));
    }
    syncTradeRoleSearch();
    return evaluation;
  }

  const sides = {
    give: {
      key: 'give', title: () => 'Tu dai', owner: () => team,
      selected: () => givePlayerId, select: (id) => { givePlayerId = id; },
      pickIds: givePickIds, protect: () => protectGive,
      setProtect: (value) => { protectGive = value; },
      query: '', role: 'Tutti', sort: 'valore',
    },
    receive: {
      key: 'receive', title: () => `${teamLabel(state, cpu.id)} dà`, owner: () => cpu,
      selected: () => receivePlayerId, select: (id) => { receivePlayerId = id; },
      pickIds: receivePickIds, protect: () => protectReceive,
      setProtect: (value) => { protectReceive = value; },
      query: '', role: 'Tutti', sort: 'valore',
    },
  };

  function sortedPlayers(side) {
    const sorters = {
      valore: (a, b) => playerTradeValue(b, state) - playerTradeValue(a, state),
      overall: (a, b) => b.overall - a.overall,
      eta: (a, b) => a.age - b.age || b.overall - a.overall,
      stipendio: (a, b) => (a.contract?.salary ?? 0) - (b.contract?.salary ?? 0),
      nome: (a, b) => a.name.localeCompare(b.name),
    };
    return [...side.owner().roster]
      .filter((player) => side.role === 'Tutti' || player.role === side.role)
      .filter((player) => !side.query
        || `${player.name} ${player.role}`.toLowerCase().includes(side.query))
      .sort(sorters[side.sort] ?? sorters.valore);
  }

  function buildSide(side) {
    const card = el('section', 'card trade-side');
    const heading = el('h5', 'trade-side-title', side.title());
    const controls = el('div', 'trade-side-controls');
    const search = el('input', 'trade-search');
    search.type = 'search';
    search.placeholder = 'Cerca giocatore…';
    search.autocomplete = 'off';
    search.setAttribute('aria-label', `Cerca giocatore: ${side.title()}`);
    const roleSelect = el('select', 'trade-role-select');
    roleSelect.setAttribute('aria-label', `Filtra per ruolo: ${side.title()}`);
    for (const role of ROLES) {
      const option = el('option', null, role);
      option.value = role;
      roleSelect.append(option);
    }
    const sortSelect = el('select', 'trade-sort-select');
    sortSelect.setAttribute('aria-label', `Ordina giocatori: ${side.title()}`);
    for (const [value, label] of [
      ['valore', 'Valore'], ['overall', 'Overall'], ['eta', 'Più giovani'],
      ['stipendio', 'Stipendio basso'], ['nome', 'Nome'],
    ]) {
      const option = el('option', null, label);
      option.value = value;
      sortSelect.append(option);
    }
    controls.append(search, roleSelect, sortSelect);

    const list = el('div', 'trade-player-list');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', `Giocatori: ${side.title()}`);
    const picksTitle = el('h6', 'trade-picks-title', 'Scelte');
    const picksWrap = el('div', 'trade-pick-years');
    const protectWrap = el('div', 'trade-protect-wrap');
    card.append(heading, controls, list, picksTitle, picksWrap, protectWrap);
    side.dom = { card, heading, list, picksWrap, protectWrap, search, roleSelect, sortSelect };

    function renderList() {
      const scrollTop = list.scrollTop;
      list.replaceChildren();
      const none = el('button', 'trade-player-row is-none', 'Nessun giocatore');
      none.type = 'button';
      none.setAttribute('aria-pressed', String(!side.selected()));
      none.addEventListener('click', () => {
        side.select(null);
        renderList();
        updateSummary();
      });
      list.append(none);
      const players = sortedPlayers(side);
      if (!players.length) {
        list.append(el('p', 'muted trade-empty', 'Nessun giocatore con questi filtri.'));
      }
      for (const player of players) {
        const row = el('button', 'trade-player-row');
        row.type = 'button';
        row.setAttribute('aria-pressed', String(player.id === side.selected()));
        row.setAttribute('aria-label',
          `${player.name}, ${player.role} ${player.overall}, ${player.age} anni, `
          + `valore ${playerTradeValue(player, state)}, ${formatMoney(player.contract?.salary ?? 0)} all'anno`);
        row.append(
          el('span', 'trade-player-name', player.name),
          el('span', 'trade-player-role', player.role),
          el('span', null, String(player.overall)),
          el('span', 'muted trade-player-age', `${player.age} anni`),
          el('strong', null, String(playerTradeValue(player, state))),
          el('span', 'muted', formatMoney(player.contract?.salary ?? 0)),
        );
        row.addEventListener('click', () => {
          // Secondo click sullo stesso giocatore: deseleziona.
          side.select(side.selected() === player.id ? null : player.id);
          list.querySelectorAll('.trade-player-row').forEach((item) => {
            item.setAttribute('aria-pressed', 'false');
          });
          row.setAttribute('aria-pressed', String(side.selected() === player.id));
          none.setAttribute('aria-pressed', String(!side.selected()));
          updateSummary();
        });
        list.append(row);
      }
      list.scrollTop = scrollTop;
    }

    function renderProtection() {
      protectWrap.replaceChildren();
      const ownerId = side.owner().id;
      const hasFirst = [...side.pickIds].some((id) => {
        const pick = pickById(id);
        return pick?.round === 1 && pick.year > state.season && pick.originalTeamId === ownerId;
      });
      if (!hasFirst) return;
      const label = el('label', 'check market-protect');
      const input = el('input');
      input.type = 'checkbox';
      input.checked = side.protect();
      input.addEventListener('change', () => {
        side.setProtect(input.checked);
        updateSummary();
      });
      label.append(input, el('span', null, 'Protezione top-3 sulla 1ª scelta'),
        infoTooltip('Protezione top-3',
          'Se questa 1ª scelta cade nelle prime 3, resta a chi l’ha ceduta: l’altra squadra riceve la 1ª dell’anno dopo senza protezione.'));
      protectWrap.append(label);
    }

    function renderPicks() {
      picksWrap.replaceChildren();
      // Raggruppate per anno con intestazione propria e ordinate
      // round/valore: in un unico mucchio di chip sembravano messe
      // a caso, soprattutto con tante scelte nello stesso round.
      const picks = sortedPicks(teamPicks(state, side.owner().id));
      if (!picks.length) {
        picksWrap.append(el('p', 'muted trade-empty', 'Nessuna scelta disponibile.'));
      }
      const byYear = new Map();
      for (const pick of picks) {
        if (!byYear.has(pick.year)) byYear.set(pick.year, []);
        byYear.get(pick.year).push(pick);
      }
      for (const [year, yearPicks] of byYear) {
        const group = el('section', 'trade-pick-year');
        const heading = el('div', 'trade-pick-year-heading');
        heading.append(
          el('h6', null, `Draft ${year}`),
          el('span', 'muted',
            `${yearPicks.length} ${yearPicks.length === 1 ? 'scelta' : 'scelte'}`),
        );
        // Una scelta per riga a tutta larghezza: le chip affiancate
        // si ammucchiavano e con tante scelte non si leggevano.
        const rows = el('div', 'trade-pick-rows');
        for (const pick of yearPicks) {
          const origin = pick.originalTeamId !== pick.ownerTeamId
            ? `Di ${teamLabel(state, pick.originalTeamId)}`
            : (side.owner().isUser ? 'Tua' : 'Sua');
          const row = el('button', 'trade-pick-row');
          row.type = 'button';
          row.setAttribute('aria-pressed', String(side.pickIds.has(pick.id)));
          row.setAttribute('aria-label',
            `${pickLabel(state, pick)}, valore ${pickValue(state, pick)}`);
          row.append(
            el('strong', 'trade-pick-round', `${pick.round}ª`),
            el('span', 'trade-pick-origin', origin),
          );
          if (pick.protection === 'top3') {
            row.append(el('span', 'trade-pick-protection', 'protetta top-3'));
          }
          row.append(el('strong', 'trade-pick-value', String(pickValue(state, pick))));
          row.addEventListener('click', () => {
            if (side.pickIds.has(pick.id)) side.pickIds.delete(pick.id);
            else side.pickIds.add(pick.id);
            row.setAttribute('aria-pressed', String(side.pickIds.has(pick.id)));
            renderProtection();
            updateSummary();
          });
          rows.append(row);
        }
        group.append(heading, rows);
        picksWrap.append(group);
      }
      renderProtection();
    }

    search.addEventListener('input', () => {
      side.query = search.value.trim().toLowerCase();
      renderList();
    });
    roleSelect.addEventListener('change', () => { side.role = roleSelect.value; renderList(); });
    sortSelect.addEventListener('change', () => { side.sort = sortSelect.value; renderList(); });
    side.renderList = renderList;
    side.renderPicks = renderPicks;
    side.refresh = () => {
      heading.textContent = side.title();
      renderList();
      renderPicks();
    };
    side.refresh();
    return card;
  }

  function renderCpuInfo() {
    const cap = capSummary(state, cpu);
    cpuInfo.textContent = `${conferenceLabel(cpu.conference)} ${divisionLabel(cpu.division)}`
      + ` · ${cpu.wins ?? 0}-${cpu.losses ?? 0}${cpu.ties ? `-${cpu.ties}` : ''}`
      + ` · ${personalityLabel[cpu.personality] ?? cpu.personality}`
      + ` · rosa ${cpu.roster.length}`
      + (cap.capSpace !== null ? ` · spazio cap ${formatMoney(cap.capSpace)}` : '');
  }

  teamSelect.addEventListener('change', () => {
    cpu = cpuTeams.find((candidate) => candidate.id === teamSelect.value) ?? cpuTeams[0];
    receivePlayerId = null;
    receivePickIds.clear();
    protectReceive = false;
    retainedReceivePct = 0;
    retainedFields.receive.select.value = '0';
    renderCpuInfo();
    sides.receive.refresh();
    updateSummary();
  });
  balanceButton.addEventListener('click', () => {
    if (!currentBalanceAction) return;
    currentBalanceAction.apply();
    sides.give.renderPicks();
    updateSummary();
  });
  resetButton.addEventListener('click', () => {
    givePlayerId = null;
    receivePlayerId = null;
    givePickIds.clear();
    receivePickIds.clear();
    protectGive = false;
    protectReceive = false;
    retainedGivePct = 0;
    retainedReceivePct = 0;
    retainedFields.give.select.value = '0';
    retainedFields.receive.select.value = '0';
    sides.give.refresh();
    sides.receive.refresh();
    updateSummary();
  });
  propose.addEventListener('click', () => {
    const result = executeTrade(state, proposal());
    if (!result.ok || !result.accepted) { status.textContent = result.reason; return; }
    refresh(`Scambio concluso con ${teamLabel(state, cpu.id)}.`);
  });

  // Ricerca prima per ruolo, in tutta la lega: si parte dal ruolo
  // che serve e si vedono le opportunità di tutte le 31 squadre,
  // invece di aprire una squadra alla volta. Il click su un
  // giocatore seleziona la sua squadra e lo prepara in «Loro
  // danno»; da lì il flusso è quello di sempre (Tu dai, scelte,
  // riepilogo) e l'invio resta manuale. Stili scoped in questa
  // sezione: nessun CSS condiviso toccato.
  const roleSearch = el('section', 'trade-role-search');
  const roleSearchStyle = el('style');
  roleSearchStyle.textContent = `
    .trade-role-search { margin: .6rem 0 .8rem; padding: .7rem .8rem;
      border: 1px solid var(--border); border-radius: 14px; background: var(--bg); }
    .trade-role-search h5 { margin: 0 0 .3rem; font-size: 1.02rem; }
    .trade-role-search-intro { margin: 0 0 .55rem; }
    .trade-role-controls { display: grid; grid-template-columns: minmax(0, 1fr) auto;
      gap: .45rem; margin: .55rem 0; }
    .trade-role-count { margin: 0 0 .45rem; }
    .trade-role-list { display: grid; gap: .3rem; max-height: 21rem; overflow-y: auto;
      padding-right: .25rem; scrollbar-gutter: stable; }
    .trade-role-row { display: grid; align-items: center; gap: .3rem .8rem; width: 100%;
      grid-template-columns: minmax(10rem, 1.1fr) minmax(9rem, .9fr) auto;
      min-height: 52px; padding: .45rem .6rem; text-align: left; box-sizing: border-box;
      border: 1px solid var(--border); border-radius: 10px;
      background: var(--surface); color: var(--text); font: inherit; cursor: pointer; }
    .trade-role-row:hover { border-color: var(--accent); }
    .trade-role-row[aria-pressed="true"] { border-color: var(--accent); font-weight: 800;
      background: color-mix(in srgb, var(--accent) 14%, var(--surface));
      box-shadow: inset 4px 0 0 var(--accent); }
    .trade-role-main { display: flex; align-items: baseline; gap: .5rem; min-width: 0; }
    .trade-role-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .trade-role-pos { font-weight: 850; white-space: nowrap; }
    .trade-role-team { min-width: 0; }
    .trade-role-team .team-badge { display: inline-flex; align-items: center; gap: .35rem; min-width: 0; }
    .trade-role-team .team-badge strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .trade-role-meta { color: var(--muted); font-size: .88rem; text-align: right;
      font-variant-numeric: tabular-nums; }
    .trade-role-meta strong { color: var(--text); }
    .trade-role-more { justify-self: center; margin-top: .55rem; }
    .trade-role-notice { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin-top: .55rem; }
    .trade-role-notice-text { flex: 1 1 16rem; margin: 0; }
    @media (max-width: 859px) {
      .trade-builder[data-step="2"] .trade-role-search,
      .trade-builder[data-step="3"] .trade-role-search,
      .trade-builder[data-step="4"] .trade-role-search { display: none; }
      .trade-role-controls { grid-template-columns: minmax(0, 1fr); }
      .trade-role-controls .trade-sort-select { width: 100%; min-height: 44px; }
      .trade-role-search .market-role-chips { flex-wrap: wrap; }
      .trade-role-search .market-chip { min-height: 44px; }
      .trade-role-list { max-height: 55dvh; }
      .trade-role-row { grid-template-columns: minmax(0, 1fr); min-height: 56px; }
      .trade-role-meta { text-align: left; }
    }`;
  roleSearch.append(roleSearchStyle, el('h5', null, 'Cerca prima per ruolo · tutta la lega'));
  roleSearch.append(el('p', 'muted trade-role-search-intro',
    'Scegli il ruolo che ti serve e confronta i giocatori di tutte le altre 31 squadre: '
    + 'valore, overall, età, stipendio e contratto in una riga per giocatore. '
    + 'Oppure salta la ricerca e scegli direttamente la squadra qui sotto.'));
  const roleSearchState = { role: 'Tutti', query: '', sort: 'valore', shown: 120 };
  const leaguePlayers = cpuTeams.flatMap((owner) => owner.roster);
  const roleSearchChips = roleChips((role) => {
    roleSearchState.role = role;
    roleSearchState.shown = 120;
    renderRoleSearchList();
  }, { counts: roleCounts(leaguePlayers), current: roleSearchState.role });
  const roleSearchControls = el('div', 'trade-role-controls');
  const roleSearchInput = el('input', 'trade-search');
  roleSearchInput.type = 'search';
  roleSearchInput.placeholder = 'Cerca giocatore o squadra in lega…';
  roleSearchInput.autocomplete = 'off';
  roleSearchInput.setAttribute('aria-label', 'Cerca giocatore o squadra in tutta la lega');
  const roleSearchSort = el('select', 'trade-sort-select');
  roleSearchSort.setAttribute('aria-label', 'Ordina la ricerca per ruolo');
  for (const [value, label] of [
    ['valore', 'Valore'], ['overall', 'Overall'], ['eta', 'Più giovani'],
    ['stipendio', 'Stipendio basso'], ['contratto', 'Contratto breve'], ['nome', 'Nome'],
  ]) {
    const option = el('option', null, label);
    option.value = value;
    roleSearchSort.append(option);
  }
  roleSearchControls.append(roleSearchInput, roleSearchSort);
  const roleSearchCount = el('p', 'muted trade-role-count');
  roleSearchCount.setAttribute('aria-live', 'polite');
  roleSearchList = el('div', 'trade-role-list');
  roleSearchList.setAttribute('role', 'group');
  roleSearchList.setAttribute('aria-label', 'Giocatori in lega per ruolo');
  const roleSearchMore = el('button', 'button trade-role-more', 'Mostra altri');
  roleSearchMore.type = 'button';
  const needs = rosterRoleNeeds(team);
  function renderRoleSearchList() {
    const scrollTop = roleSearchList.scrollTop;
    const results = tradeRoleSearchResults(state, roleSearchState);
    const visible = results.slice(0, roleSearchState.shown);
    roleSearchCount.textContent = `${results.length} ${results.length === 1 ? 'giocatore' : 'giocatori'}`
      + (roleSearchState.role !== 'Tutti' ? ` · ruolo ${roleSearchState.role}` : ' · tutti i ruoli')
      + ' in 31 squadre'
      + (visible.length < results.length ? ` · ne mostro ${visible.length}` : '');
    roleSearchList.replaceChildren();
    if (!visible.length) {
      roleSearchList.append(el('p', 'muted trade-empty',
        'Nessun giocatore con questi filtri: prova un altro ruolo o azzera la ricerca.'));
    }
    for (const { player, team: owner, value } of visible) {
      const yearsLeft = player.contract?.yearsLeft ?? 0;
      const salary = formatMoney(player.contract?.salary ?? 0);
      const row = el('button', 'trade-role-row');
      row.type = 'button';
      row.dataset.playerId = player.id;
      row.dataset.teamId = owner.id;
      row.setAttribute('aria-pressed',
        String(player.id === receivePlayerId && owner.id === cpu.id));
      row.setAttribute('aria-label',
        `${player.name}, ${player.role} ${player.overall}, ${teamLabel(state, owner.id)}, `
        + `${player.age} anni, valore ${value}, ${salary} all'anno, `
        + `contratto ${yearsLeft} ${yearsLeft === 1 ? 'anno' : 'anni'}. `
        + 'Seleziona squadra e giocatore in Loro danno.');
      const main = el('span', 'trade-role-main');
      main.append(
        el('strong', 'trade-role-name', player.name),
        el('span', 'trade-role-pos', `${player.role} ${player.overall}`),
      );
      if (needs[player.role] > 0) main.append(el('span', 'need-badge', 'Bisogno rosa'));
      const teamCell = el('span', 'trade-role-team');
      teamCell.append(teamBadge(owner));
      const meta = el('span', 'trade-role-meta');
      const injured = (player.injuryDays ?? 0) > 0
        ? ` · infortunato (${player.injuryDays} giorni)` : '';
      meta.append(
        el('span', null, 'Valore '),
        el('strong', null, String(value)),
        el('span', null,
          ` · ${player.age} anni · ${salary}/anno · contratto ${yearsLeft} `
          + `${yearsLeft === 1 ? 'anno' : 'anni'}${injured}`),
      );
      row.append(main, teamCell, meta);
      row.addEventListener('click', () => pickLeaguePlayer(player, owner));
      roleSearchList.append(row);
    }
    roleSearchMore.hidden = visible.length >= results.length;
    if (!roleSearchMore.hidden) {
      roleSearchMore.textContent = `Mostra altri (${results.length - visible.length} restanti)`;
    }
    roleSearchList.scrollTop = scrollTop;
  }
  function pickLeaguePlayer(player, owner) {
    // Secondo click sullo stesso giocatore: lo toglie da «Loro
    // danno» ma lascia squadra e filtri come sono.
    if (receivePlayerId === player.id && cpu.id === owner.id) {
      receivePlayerId = null;
      retainedReceivePct = 0;
      retainedFields.receive.select.value = '0';
      sides.receive.refresh();
      updateSummary();
      return;
    }
    if (cpu.id !== owner.id) {
      // Cambio squadra come dal menu: scelte/protezione/ritenzione
      // del lato loro si azzerano, il resto della proposta resta.
      cpu = owner;
      teamSelect.value = owner.id;
      receivePickIds.clear();
      protectReceive = false;
      retainedReceivePct = 0;
      retainedFields.receive.select.value = '0';
      renderCpuInfo();
    }
    receivePlayerId = player.id;
    // In «Loro danno» il giocatore deve vedersi subito: filtro sul
    // suo ruolo e ricerca azzerata, così è già selezionato in lista.
    sides.receive.role = player.role;
    sides.receive.query = '';
    if (sides.receive.dom) {
      sides.receive.dom.roleSelect.value = player.role;
      sides.receive.dom.search.value = '';
    }
    sides.receive.refresh();
    updateSummary();
  }
  roleSearchInput.addEventListener('input', () => {
    roleSearchState.query = roleSearchInput.value.trim();
    roleSearchState.shown = 120;
    renderRoleSearchList();
  });
  roleSearchSort.addEventListener('change', () => {
    roleSearchState.sort = roleSearchSort.value;
    roleSearchState.shown = 120;
    renderRoleSearchList();
  });
  roleSearchMore.addEventListener('click', () => {
    roleSearchState.shown += 240;
    renderRoleSearchList();
  });
  const roleSearchNotice = el('div', 'trade-role-notice');
  roleSearchNoticeText = el('p', 'muted trade-role-notice-text');
  roleSearchNoticeText.setAttribute('aria-live', 'polite');
  roleSearchNext = el('button', 'button primary', 'Vai a «Tu dai»');
  roleSearchNext.type = 'button';
  roleSearchNext.hidden = true;
  roleSearchNext.addEventListener('click', () => {
    if (window.matchMedia('(max-width: 859px)').matches) setTradeStep('2');
    else columns.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  roleSearchNotice.append(roleSearchNoticeText, roleSearchNext);
  roleSearch.append(roleSearchChips, roleSearchControls, roleSearchCount,
    roleSearchList, roleSearchMore, roleSearchNotice);
  builder.insertBefore(roleSearch, toolbar);
  renderRoleSearchList();
  syncTradeRoleSearch();

  const stickyBar = el('div', 'trade-sticky-bar');
  const stickyBalance = el('strong', 'trade-sticky-balance', '—');
  const stickyVerdict = el('span', 'muted trade-sticky-verdict', '');
  const stickyPropose = el('button', 'button primary', 'Proponi scambio');
  stickyPropose.type = 'button';
  stickyPropose.addEventListener('click', () => propose.click());
  stickyBar.append(stickyBalance, stickyVerdict, stickyPropose);
  sideSticky = { balance: stickyBalance, verdict: stickyVerdict, propose: stickyPropose };
  columns.append(buildSide(sides.give), buildSide(sides.receive));
  builder.append(summary, columns, stickyBar);
  renderCpuInfo();
  updateSummary();
  const noOffers = el('section', 'card');
  noOffers.append(el('h4', null, 'Offerte'),
    el('p', 'muted', 'Nessuna offerta in arrivo questa settimana: proponi tu uno scambio.'));
  wrap.append(renderTabs('Scambi', [
    { label: offers.length ? `Offerte (${offers.length})` : 'Offerte', content: offersCard ?? noOffers },
    { label: 'Proponi', content: builder },
  ], 'management-subtabs', { preserveKey: 'market-trades' }));
  return wrap;
}

// Firma in practice squad a stagione in corso: lista
// con scroll interno e filtri ruolo, costo practice in
// chiaro prima di firmare. Stessa card in preseason.
function practiceSigningCard(ctx, team, refresh, status) {
  const state = ctx.state;
  ensureInSeasonFreeAgents(state);
  const card = el('section', 'card');
  card.append(el('h4', null, `Firma in practice squad (${team.practiceSquad.length}/${PRACTICE_SQUAD_LIMIT})`));
  card.append(el('p', 'muted',
    'Contratto practice ridotto rispetto alla richiesta da rosa, piccolo bonus firma. ' +
    'Chi firmi può essere promosso in rosa (tagliando un giocatore se sei a 53) ' +
    'oppure rubato da una CPU con indennizzo, se accetti l’offerta; nella tab Avversarie puoi fare lo stesso con le practice CPU. ' +
    'Anche gli overall 85+ possono firmare in practice, ma se a fine stagione sono ancora lì tornano free agent: promuovili prima per tenerli. ' +
    'La promozione in rosa costa il 55% della richiesta effettiva (sconto da invenduto incluso) ed è dichiarata in ogni riga. ' +
    'In practice squad ci si allena a ritmo ridotto: la crescita vale circa metà rispetto alla rosa.'));
  const view = freeAgentView('practice');
  const needs = rosterRoleNeeds(team);
  const roleStatus = rosterRoleStatus(team);
  const listWrap = el('div', 'market-list market-scroll-list');
  listWrap.setAttribute('aria-label', 'Free agent firmabili in practice squad');
  const resultCount = el('p', 'muted market-result-count');
  function renderList() {
    const scrollTop = listWrap.scrollTop;
    listWrap.replaceChildren();
    const costOf = (player) => practiceContractSalary(player, state);
    const available = sortFreeAgents(
      filterFreeAgents(state.freeAgents, view, needs, costOf, null),
      view.sort, costOf);
    resultCount.textContent = `${available.length} free agent`
      + (view.role !== 'Tutti' ? ` · ruolo ${view.role}` : '')
      + (view.rookieOnly ? ' · solo rookie' : '')
      + (view.needsOnly ? ' · solo bisogni rosa' : '');
    if (!available.length) {
      listWrap.append(el('p', 'muted',
        'Nessun free agent con questi filtri. Azzera i filtri per rivederli tutti.'));
    }
    for (const player of available) {
      const row = el('article', 'card market-row');
      const text = el('div', 'market-row-text');
      const title = freeAgentNameLine(player);
      const badge = needBadge(roleStatus, player.role);
      if (badge) title.append(badge);
      text.append(
        title,
        el('small', null, `Potenziale ${player.potential} · ${player.personality} · practice ${formatMoney(practiceContractSalary(player, state))}/anno · promozione in rosa ${formatMoney(practicePromotionSalary(player, state))}/anno · practice fuori dal cap${player.overall >= 85 ? ' · 85+: libero a fine stagione se resta in practice' : ''}`),
      );
      const sign = el('button', 'button primary market-row-action', 'Firma in practice');
      sign.type = 'button';
      sign.disabled = team.practiceSquad.length >= PRACTICE_SQUAD_LIMIT || Boolean(state.liveMatch);
      sign.setAttribute('aria-label', `Firma ${player.name} in practice squad`);
      sign.addEventListener('click', () => {
        const result = signFreeAgentToPracticeSquad(state, team.id, player.id);
        if (!result.ok) { status.textContent = result.reason; return; }
        refresh(`${player.name} firmato in practice squad a ${formatMoney(result.salary)}/anno. Practice a ${team.practiceSquad.length}/${PRACTICE_SQUAD_LIMIT}.`);
      });
      row.append(text, sign);
      listWrap.append(row);
    }
    listWrap.scrollTop = scrollTop;
  }
  const filters = el('div', 'market-filters');
  const chips = roleChips((role) => { view.role = role; renderList(); },
    { counts: roleCounts(state.freeAgents), current: view.role });
  filters.append(chips);
  filters.append(freeAgentSortControls(view,
    state.freeAgents.filter(isRookieFreeAgent).length,
    (reset) => { if (reset) refresh('Filtri firma practice azzerati.'); else renderList(); }));
  card.append(needsSummary(team, (role) => {
    view.role = role;
    chips.setRole(role);
    renderList();
  }), filters, resultCount, listWrap);
  renderList();
  return card;
}

// Practice squad avversarie: le sfogli tutte e puoi offrire lo
// stesso indennizzo che le CPU offrono per i tuoi (overall da 68,
// max 2 acquisti a settimana, entra in rosa con contratto di
// 2 anni al 70% del mercato). Nessun taglio automatico: se la
// rosa è piena fai posto tu prima, come per le promozioni.
function cpuPracticePanel(ctx, team, refresh, status) {
  const state = ctx.state;
  const card = el('section', 'card');
  const entries = cpuPracticeSquadPlayers(state);
  const offerStatus = userPracticeOfferStatus(state);
  const canOffer = ['regular', 'preseason'].includes(state.phase);
  const rosterLimit = state.phase === 'preseason' ? PRESEASON_LIMIT : ROSTER_LIMIT;
  const rosterFull = team.roster.length >= rosterLimit;
  card.append(el('h4', null, 'Practice avversarie'));
  card.append(el('p', 'muted', canOffer
    ? `Offri l'indennizzo e il giocatore entra subito nella tua rosa: contratto 2 anni al 70% del mercato, overall da ${PRACTICE_OFFER_MIN_OVERALL}, massimo ${PRACTICE_OFFER_WEEKLY_LIMIT} acquisti a settimana (ne restano ${offerStatus.remaining}). Stessa formula delle offerte CPU per i tuoi.${rosterFull ? ` Rosa a ${rosterLimit}: taglia un giocatore nella tab Rosa per fare spazio, nessun taglio automatico.` : ''}`
    : 'Le offerte per le practice avversarie si fanno in preseason e stagione regolare.'));
  const listWrap = el('div', 'market-list market-scroll-list');
  listWrap.setAttribute('aria-label', 'Giocatori nelle practice squad avversarie');
  const resultCount = el('p', 'muted market-result-count');
  function renderList() {
    const scrollTop = listWrap.scrollTop;
    listWrap.replaceChildren();
    const available = entries.filter((entry) =>
      cpuPracticeView.role === 'Tutti' || entry.player.role === cpuPracticeView.role);
    resultCount.textContent = `${available.length} giocatori in practice avversarie`
      + (cpuPracticeView.role !== 'Tutti' ? ` · ruolo ${cpuPracticeView.role}` : '');
    if (!available.length) {
      listWrap.append(el('p', 'muted', 'Nessun giocatore con questo filtro nelle practice avversarie.'));
    }
    for (const entry of available) {
      const { player } = entry;
      const row = el('article', 'card market-row');
      const text = el('div', 'market-row-text');
      text.append(
        el('strong', null, `${player.name} · ${player.role} ${player.overall} · ${player.age} anni`),
        el('small', null, `${entry.teamName} · potenziale ${player.potential} · indennizzo ${formatMoney(entry.compensation)} · contratto ${formatMoney(entry.salary)}/anno per 2 anni`),
      );
      const offer = el('button', 'button primary market-row-action', 'Offri indennizzo');
      offer.type = 'button';
      offer.disabled = !canOffer || !entry.eligible || rosterFull
        || offerStatus.remaining <= 0 || Boolean(state.liveMatch);
      offer.setAttribute('aria-label',
        `Offri indennizzo per ${player.name} dei ${entry.teamName}`);
      if (!entry.eligible) {
        offer.textContent = `Sotto ${PRACTICE_OFFER_MIN_OVERALL}`;
      }
      offer.addEventListener('click', async () => {
        if (!await showConfirmDialog({
          title: `Prendere ${player.name} dai ${entry.teamName}?`,
          message: [
            `Indennizzo in cassa ai ${entry.teamName}: ${formatMoney(entry.compensation)}.`,
            `Entra nella tua rosa (${team.roster.length} → ${team.roster.length + 1}) con contratto ${formatMoney(entry.salary)}/anno per 2 anni, contato nel salary cap.`,
            `Acquisti practice questa settimana: ${offerStatus.used + 1}/${PRACTICE_OFFER_WEEKLY_LIMIT}.`,
          ].join('\n'),
          confirmLabel: 'Offri indennizzo',
          opener: offer,
        })) return;
        const result = offerForCpuPracticePlayer(state, entry.teamId, player.id);
        if (!result.ok) { status.textContent = result.reason; return; }
        refresh(`${player.name} preso dai ${entry.teamName} per ${formatMoney(result.compensation)}: rosa a ${team.roster.length}, contratto ${formatMoney(result.salary)}/anno per 2 anni.`);
      });
      row.append(text, offer);
      listWrap.append(row);
    }
    listWrap.scrollTop = scrollTop;
  }
  const filters = el('div', 'market-filters');
  const chips = roleChips((role) => { cpuPracticeView.role = role; renderList(); },
    { counts: roleCounts(entries.map((entry) => entry.player)), current: cpuPracticeView.role });
  filters.append(chips);
  card.append(filters, resultCount, listWrap);
  renderList();
  return card;
}

function cutsPanel(ctx, team, refresh, status) {
  const state = ctx.state;
  const finance = financeSummary(state, team);
  const wrap = el('div', 'management-panel');
  const grid = el('div', 'management-grid');
  const rosterCard = el('section', 'card');
  rosterCard.append(el('h4', null, `Rosa (${team.roster.length})`));
  const canManageRoster = state.phase === 'preseason' || IN_SEASON_PHASES.includes(state.phase);
  // In free agency si può già tagliare: serve a liberare cap e
  // firmare il sostituto nella stessa finestra. Spostamento in
  // practice e firme practice restano in preseason/stagione.
  const canCutRoster = canManageRoster || state.phase === 'offseason-free-agency';
  rosterCard.append(el('p', 'muted', state.phase === 'preseason'
    ? `Taglia fino a ${ROSTER_LIMIT}${finance.cap === null ? '' : ` e rientra nel salary cap ${formatMoney(finance.cap)} (spazio ${formatMoney(finance.capSpace)})`}. Tutti possono andare in practice squad, a qualsiasi età.`
    : state.phase === 'offseason-free-agency'
      ? 'In free agency puoi tagliare un giocatore per liberare cap e firmare il sostituto nella stessa finestra. Spostamento in practice squad e firme practice si sbloccano in preseason.'
      : canManageRoster
        ? `In stagione puoi tagliare un giocatore per fare spazio a una promozione dalla practice squad. Tutti possono andare in practice squad, a qualsiasi età, se c'è posto.`
        : 'Rosa e practice si gestiscono in preseason e durante la stagione.'));
  const confirmCut = async (player, practiceSquad, opener) => {
    const quote = buyoutQuote(state, team, player);
    if (!quote.cash && !quote.currentDead) return true;
    // Previsione reale con la regola dei primi 53, non cap hit meno
    // dead money: fuori dai 53 lo spazio cala, dentro entra il 54°.
    const capNote = quote.rosterSize <= ROSTER_LIMIT
      ? null
      : quote.countsInTop53
        ? `Il 54° contratto (${formatMoney(quote.replacementCapHit)}) entra nel conteggio dei 53.`
        : 'È fuori dai 53 cap hit più cari: il suo stipendio non occupa cap, ma il dead money sì.';
    return showConfirmDialog({
      title: practiceSquad ? `Tagliare ${player.name} in practice squad?` : `Tagliare ${player.name}?`,
      message: [
        `Buyout in cassa (garantito residuo): ${formatMoney(quote.cash)}.`,
        `Dead cap quest'anno: ${formatMoney(quote.currentDead)}; futuro: ${formatMoney(quote.futureDead)}.`,
        `Variazione reale spazio cap: ${formatSignedMoney(quote.capSpaceDelta)} `
          + `(spazio ${formatMoney(quote.capSpaceBefore)} → ${formatMoney(quote.capSpaceAfter)}).`,
        ...(capNote ? [capNote] : []),
      ].join('\n'),
      confirmLabel: practiceSquad ? 'Taglia in practice' : 'Taglia',
      danger: true,
      opener,
    });
  };
  const list = el('div', 'market-list market-scroll-list');
  for (const player of [...team.roster].sort((a, b) => a.overall - b.overall)) {
    const row = el('article', 'card market-row');
    const text = el('div', 'market-row-text');
    text.append(
      el('strong', null, `${player.name} · ${player.role} ${player.overall} · ${player.age} anni`),
      el('small', null, `Potenziale ${player.potential} · ${formatMoney(player.contract?.salary ?? 0)}/anno · ${player.contract?.yearsLeft ?? 0} anni`),
    );
    const actions = el('div', 'action-row market-row-actions');
    if (canManageRoster) {
      const practice = el('button', 'button', 'Practice');
      practice.type = 'button';
      practice.disabled = team.practiceSquad.length >= PRACTICE_SQUAD_LIMIT || Boolean(state.liveMatch);
      practice.setAttribute('aria-label', `Taglia ${player.name} in practice squad`);
      practice.addEventListener('click', async () => {
        if (!await confirmCut(player, true, practice)) return;
        const result = cutPlayer(state, team.id, player.id, { practiceSquad: true });
        if (!result.ok) { status.textContent = result.reason; return; }
        refresh(`${player.name} in practice squad. Rosa a ${team.roster.length}. Buyout ${formatMoney(result.buyout?.cash ?? 0)}, dead cap ${formatMoney(result.buyout?.currentDead ?? 0)}.`);
      });
      actions.append(practice);
    }
    const cut = el('button', 'button', 'Taglia');
    cut.type = 'button';
    cut.disabled = !canCutRoster || Boolean(state.liveMatch);
    cut.setAttribute('aria-label', `Taglia ${player.name}`);
    cut.addEventListener('click', async () => {
      if (!await confirmCut(player, false, cut)) return;
      const result = cutPlayer(state, team.id, player.id);
      if (!result.ok) { status.textContent = result.reason; return; }
      refresh(`${player.name} tagliato: ora è free agent. Rosa a ${team.roster.length}. Buyout ${formatMoney(result.buyout?.cash ?? 0)}, dead cap ${formatMoney(result.buyout?.currentDead ?? 0)}.`);
    });
    actions.append(cut);
    row.append(text, actions);
    list.append(row);
  }
  rosterCard.append(list);
  grid.append(rosterCard);

  const practiceCard = el('section', 'card');
  practiceCard.append(el('h4', null, `Practice squad (${team.practiceSquad.length}/${PRACTICE_SQUAD_LIMIT})`));
  if (!team.practiceSquad.length) practiceCard.append(el('p', 'muted', 'Vuota: firma un free agent qui sotto o manda qui un giocatore tagliato.'));
  const practiceList = el('div', 'market-list market-scroll-list');
  for (const player of team.practiceSquad) {
    const row = el('article', 'card market-row');
    const text = el('div', 'market-row-text');
    text.append(
      el('strong', null, `${player.name} · ${player.role} ${player.overall} · ${player.age} anni`),
      el('small', null, `Potenziale ${player.potential} · contratto practice ${formatMoney(player.contract?.salary ?? 0)}/anno · promozione in rosa ${formatMoney(practicePromotionSalary(player, state))}/anno`),
    );
    const actions = el('div', 'action-row market-row-actions');
    const promote = el('button', 'button primary', 'Promuovi');
    promote.type = 'button';
    promote.disabled = Boolean(state.liveMatch);
    promote.setAttribute('aria-label', `Promuovi ${player.name} in rosa`);
    promote.addEventListener('click', () => {
      const result = promotePracticePlayer(state, team.id, player.id);
      if (!result.ok) { status.textContent = result.reason; return; }
      refresh(`${player.name} promosso in rosa. Rosa a ${team.roster.length}.`);
    });
    const release = el('button', 'button', 'Taglia');
    release.type = 'button';
    release.disabled = Boolean(state.liveMatch);
    release.setAttribute('aria-label', `Taglia ${player.name} dalla practice squad`);
    release.addEventListener('click', () => {
      const result = releasePracticePlayer(state, team.id, player.id);
      if (!result.ok) { status.textContent = result.reason; return; }
      refresh(`${player.name} tagliato dalla practice squad: ora è free agent.`);
    });
    actions.append(promote, release);
    row.append(text, actions);
    practiceList.append(row);
  }
  practiceCard.append(practiceList);
  const offers = practiceSquadOffers(state);
  for (const offer of offers) {
    const offerCard = el('section', 'card market-offer');
    offerCard.append(el('p', null,
      `${teamLabel(state, offer.fromTeamId)} vuole ${offer.playerName} (${offer.role} ${offer.overall}) dalla tua practice squad: indennizzo ${formatMoney(offer.compensation)}.`));
    const actions = el('div', 'action-row');
    const accept = el('button', 'button primary', 'Accetta indennizzo');
    accept.type = 'button';
    accept.disabled = Boolean(state.liveMatch);
    accept.setAttribute('aria-label', `Accetta indennizzo per ${offer.playerName}`);
    accept.addEventListener('click', () => {
      const result = acceptPracticeOffer(state, offer);
      if (!result.ok) { status.textContent = result.reason; return; }
      refresh(`${offer.playerName} ceduto per ${formatMoney(offer.compensation)}.`);
    });
    const reject = el('button', 'button', 'Rifiuta');
    reject.type = 'button';
    reject.setAttribute('aria-label', `Rifiuta offerta per ${offer.playerName}: resta in practice squad`);
    reject.addEventListener('click', () => {
      dismissPracticeOffer(state, offer);
      refresh(`Offerta rifiutata: ${offer.playerName} resta nella tua practice squad.`);
    });
    actions.append(accept, reject);
    offerCard.append(actions);
    practiceCard.append(offerCard);
  }
  grid.append(practiceCard);
  const signPanel = canManageRoster
    ? practiceSigningCard(ctx, team, refresh, status)
    : el('p', 'muted', 'Le firme in practice squad si fanno in preseason e durante la stagione.');
  wrap.append(renderTabs('Rosa e practice', [
    { label: `Rosa (${team.roster.length})`, content: rosterCard },
    { label: `Practice (${team.practiceSquad.length}/${PRACTICE_SQUAD_LIMIT})`, content: practiceCard },
    { label: 'Firma', content: signPanel },
    { label: 'Avversarie', ariaLabel: 'Practice avversarie',
      content: cpuPracticePanel(ctx, team, refresh, status) },
  ], 'management-subtabs', { preserveKey: 'market-cuts' }));
  return wrap;
}

function pickOriginLabel(state, pick) {
  return pick.originalTeamId === pick.ownerTeamId
    ? 'Tua'
    : teamLabel(state, pick.originalTeamId);
}

function picksPanel(ctx, team) {
  const state = ctx.state;
  const wrap = el('div', 'management-panel');
  const grid = el('div', 'management-grid picks-grid');
  for (const year of [state.season + 1, state.season + 2]) {
    const card = el('section', 'card picks-card');
    const picks = teamPicks(state, team.id).filter((pick) => pick.year === year);
    const totalValue = picks.reduce((sum, pick) => sum + pickValue(state, pick), 0);
    const heading = el('div', 'picks-heading');
    heading.append(
      el('h4', null, `Tue scelte ${year}`),
      el('span', 'picks-summary',
        `${picks.length} ${picks.length === 1 ? 'scelta' : 'scelte'} · valore ${totalValue.toFixed(1)}`),
    );
    card.append(heading);
    if (!picks.length) card.append(el('p', 'muted', 'Nessuna scelta: le hai cedute tutte.'));
    // Una riga per scelta: con tante scelte nello stesso round
    // l'elenco unito dai punti diventava illeggibile. Round a
    // sinistra, provenienza al centro, valore allineato a destra;
    // dentro lo stesso round ordina dal valore più alto.
    const table = el('table', 'picks-table');
    table.append(el('caption', 'sr-only', `Scelte ${year}, una per riga`));
    const thead = el('thead');
    const headRow = el('tr');
    for (const [label, className] of [['Round', null], ['Provenienza', null], ['Valore', 'numeric']]) {
      const th = el('th', className, label);
      th.scope = 'col';
      headRow.append(th);
    }
    thead.append(headRow);
    const tbody = el('tbody');
    for (let round = 1; round <= DRAFT_ROUNDS; round++) {
      const owned = picks
        .filter((pick) => pick.round === round)
        .sort((a, b) => pickValue(state, b) - pickValue(state, a));
      if (!owned.length) {
        const row = el('tr', 'picks-row is-traded picks-round-start');
        const roundCell = el('th', 'picks-round', `${round}ª`);
        roundCell.scope = 'row';
        row.append(roundCell, el('td', null, 'Ceduta'), el('td', 'numeric', '—'));
        tbody.append(row);
        continue;
      }
      owned.forEach((pick, index) => {
        const row = el('tr', `picks-row${index === 0 ? ' picks-round-start' : ''}`);
        const roundCell = el('th', 'picks-round', `${round}ª`);
        roundCell.scope = 'row';
        const origin = el('td', 'picks-origin');
        origin.append(el('span', null, pickOriginLabel(state, pick)));
        if (pick.protection === 'top3') {
          origin.append(el('span', 'picks-protection', 'protetta top-3'));
        }
        row.append(
          roundCell,
          origin,
          el('td', 'numeric picks-value', pickValue(state, pick).toFixed(1)),
        );
        tbody.append(row);
      });
    }
    table.append(thead, tbody);
    card.append(table);
    grid.append(card);
  }
  wrap.append(grid);
  const { dialog, close } = listDialog('Registro scelte di tutta la lega', (body) => {
    const list = el('div', 'picks-register market-scroll-list');
    for (const cpu of state.teams) {
      const picks = teamPicks(state, cpu.id)
        .sort((a, b) => a.year - b.year || a.round - b.round
          || pickValue(state, b) - pickValue(state, a));
      const section = el('section', 'picks-register-team');
      section.append(el('h5', null,
        `${teamLabel(state, cpu.id)} (${picks.length})`));
      if (!picks.length) {
        section.append(el('p', 'muted', 'Nessuna scelta futura'));
      } else {
        const chips = el('div', 'picks-register-chips');
        for (const pick of picks) {
          chips.append(el('span', 'picks-register-chip',
            `${pick.year} · ${pick.round}ª · ${pickOriginLabel(state, pick)}`));
        }
        section.append(chips);
      }
      list.append(section);
    }
    body.append(list);
  });
  const detail = el('button', 'button', 'Registro scelte lega');
  detail.type = 'button';
  detail.setAttribute('aria-haspopup', 'dialog');
  detail.addEventListener('click', () => { dialog.showModal(); close.focus(); });
  dialog.addEventListener('close', () => detail.focus());
  const detailRow = el('div', 'action-row');
  detailRow.append(detail);
  wrap.append(detailRow, dialog);
  return wrap;
}
