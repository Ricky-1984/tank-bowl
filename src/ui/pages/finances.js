// Pagina Finanze: salary cap obbligatorio da 132,5 M€ iniziali.
// Tab Panoramica / Bilancio / Prezzi e sponsor / Contratti, card
// affiancate e liste con scroll interno: poco scrolling di pagina.
import { el } from '../components/team-badge.js';
import { currentLocale } from '../../utils/language.js';
import { renderTabs } from '../components/tabs.js';
import { renewalControl } from '../components/renewal-dialog.js';
import { infoTooltip, labelWithInfo, potentialTooltip } from '../components/info-tooltip.js';
import { showConfirmDialog } from '../components/message-dialog.js';
import { kitSvg } from '../components/team-kit.js';
import { isCaptain } from '../../engine/team-identity.js';
import { userTeam } from '../../state/game-state.js';
import { STAFF_ROLES, potentialEstimate, starterIds } from '../../engine/management.js';
import {
  MERCH_LEVELS, alternateLaunchStatus, deadMoneyBySeason, chooseSponsor,
  contractCapHit, expectedAttendance, financeSummary, formatMoney,
  guaranteedRemaining, launchAlternateKit, setMerchLevel, setTicketPrice,
  sponsorOffers, staffSalary,
} from '../../engine/finances.js';
import {
  restructureContract, restructureQuote, restructureSuggestions, restructureUsage,
} from '../../engine/market.js';

function metric(label, value) {
  const row = el('div', 'management-metric');
  row.append(el('span', null, label), el('strong', null, String(value)));
  return row;
}

const DEAD_MONEY_KIND_LABELS = {
  buyout: 'buyout garantito',
  'bonus-ristrutturato': 'bonus ristrutturato',
  'anno-void': 'anno void',
  'salario-trattenuto': 'salario trattenuto',
  'dead-money': 'dead money',
};

// Dettaglio voci che formano il totale dead money di una stagione:
// una voce per riga, giocatore · tipo: importo, totale in fondo.
function deadMoneyDetailText(row) {
  if (!row?.entries?.length) return 'Nessuna voce di dead money in questa stagione.';
  const lines = row.entries.map((entry) => {
    const kind = DEAD_MONEY_KIND_LABELS[entry.kind] ?? entry.kind;
    return `${entry.playerName || 'Giocatore'} · ${kind}: ${formatMoney(entry.amount)}`;
  });
  lines.push(`Totale ${row.season}: ${formatMoney(row.total)}`);
  return lines.join('\n');
}

function deadMoneyTooltip(row) {
  const tip = infoTooltip(`Dettaglio dead money ${row.season}`, deadMoneyDetailText(row));
  tip.classList.add('dead-money-tooltip');
  tip.dataset.deadMoneyDetail = String(row.season);
  // Il dettaglio è largo: sposta il riquadro quel tanto che basta
  // per restare dentro il viewport anche su mobile, dove l'icona
  // può stare vicino al bordo destro o sinistro.
  const clamp = () => requestAnimationFrame(() => {
    const text = tip.querySelector('.info-tooltip-text');
    if (!text) return;
    text.style.transform = '';
    const rect = text.getBoundingClientRect();
    const margin = 12;
    let shift = 0;
    if (rect.right > innerWidth - margin) shift = innerWidth - margin - rect.right;
    if (rect.left + shift < margin) shift = margin - rect.left;
    if (shift) text.style.transform = `translateX(calc(-50% + ${shift}px))`;
  });
  tip.addEventListener('mouseenter', clamp);
  tip.addEventListener('focusin', clamp);
  tip.addEventListener('click', clamp);
  return tip;
}

export function renderFinances(root, ctx) {
  const state = ctx.state;
  const team = userTeam(state);
  const summary = financeSummary(state, team);
  root.append(el('h2', null, 'Finanze'));
  const status = el('p', 'management-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const capText = `salary cap ${formatMoney(summary.cap)} · spazio cap ${formatMoney(summary.capSpace)}${summary.overCap ? ' · sopra il cap: rientra in preseason' : ''}`;
  status.textContent = summary.cash < 0
    ? `Cassa in rosso: ${formatMoney(summary.cash)}. Gli interessi settimanali pesano: alza entrate o taglia stipendi in offseason. ${capText}.`
    : `Cassa ${formatMoney(summary.cash)} · bilancio settimanale ${summary.weeklyBalance >= 0 ? '+' : ''}${formatMoney(summary.weeklyBalance)} · ${capText}.`;
  root.append(status);
  const refresh = (message) => {
    ctx.save();
    ctx.refresh?.();
    if (message) {
      const next = document.querySelector('.management-status');
      if (next) next.textContent = message;
    }
  };
  root.append(renderTabs('Sezioni finanze', [
    { label: 'Panoramica', content: overviewPanel(state, team, summary) },
    { label: 'Bilancio', content: ledgerPanel(state, team, summary) },
    { label: 'Prezzi e sponsor', content: sponsorPanel(ctx, team, summary, refresh, status) },
    { label: 'Contratti', content: contractsPanel(ctx, team, summary, refresh) },
  ], 'management-tabs market-tabs', { preserveKey: 'finanze-sezioni' }));
}

function overviewPanel(state, team, summary) {
  const wrap = el('div', 'management-panel');
  const grid = el('div', 'management-grid');
  const cash = el('section', 'card');
  cash.append(el('h4', null, 'Cassa'));
  const metrics = el('div', 'management-metrics opponent-metrics');
  metrics.append(
    metric('Cassa', formatMoney(summary.cash)),
    metric('Entrate/settimana', formatMoney(summary.weeklyIncome)),
    metric('Uscite/settimana', formatMoney(summary.weeklyExpenses)),
    metric('Bilancio/settimana', `${summary.weeklyBalance >= 0 ? '+' : ''}${formatMoney(summary.weeklyBalance)}`),
    metric('Monte stipendi', formatMoney(summary.payroll)),
    metric('Salary cap', formatMoney(summary.cap)),
    metric('Spazio cap', formatMoney(summary.capSpace)),
    (() => {
      const row = el('div', 'management-metric');
      const label = el('span', 'label-with-info');
      label.append(el('span', null, 'Dead money'));
      const current = deadMoneyBySeason(team, state.season)
        .find((entry) => entry.season === state.season)
        ?? { season: state.season, total: summary.deadMoney, entries: [] };
      label.append(deadMoneyTooltip(current));
      row.append(label, el('strong', null, formatMoney(summary.deadMoney)));
      return row;
    })(),
    metric('Salario trattenuto', `${formatMoney(summary.retainedCash)}/anno`),
    metric('Staff/anno', formatMoney(summary.staffPayroll)),
  );
  cash.append(metrics);
  cash.append(el('p', 'muted',
    'Entrate settimanali: diritti TV e rata sponsor. Uscite: stipendi giocatori e staff a rate, manutenzione, interessi se sei in rosso. ' +
    'Biglietti, merch e servizi arrivano a ogni partita in casa. ' +
    `Il cap obbligatorio conta i 53 cap hit di rosa più cari più il dead money (ora ${formatMoney(summary.capPayroll)}); practice squad e staff sono fuori. Ristrutturazioni, buyout e salario trattenuto si gestiscono in Contratti e Mercato → Scambi.`));
  grid.append(cash);

  const season = el('section', 'card');
  season.append(el('h4', null, `Stagione ${state.season}`));
  const seasonMetrics = el('div', 'management-metrics opponent-metrics');
  seasonMetrics.append(
    metric('Entrate stagione', formatMoney(summary.seasonIncome)),
    metric('Uscite stagione', formatMoney(summary.seasonExpenses)),
    metric('Saldo stagione', `${summary.seasonBalance >= 0 ? '+' : ''}${formatMoney(summary.seasonBalance)}`),
    metric('Spettatori medi', summary.averageAttendance ? summary.averageAttendance.toLocaleString(currentLocale()) : '—'),
    metric('Prezzo biglietto', `${summary.ticketPrice} €`),
    metric('Contratti in scadenza', summary.expiring),
  );
  season.append(seasonMetrics);
  season.append(el('p', 'muted', summary.sponsor.id
    ? `Sponsor: ${summary.sponsor.name}, ${formatMoney(summary.sponsor.annual * summary.incomeMultiplier)}/anno + bonus vittoria ${formatMoney(summary.sponsor.winBonus * summary.incomeMultiplier)} e playoff ${formatMoney(summary.sponsor.playoffBonus * summary.incomeMultiplier)} · contratto fino al ${summary.sponsor.contract?.endSeason ?? '—'}${summary.sponsor.contract?.grace ? ' (grazia migrazione, uscita senza penale)' : ''}.`
    : 'Sponsor: nessuno, contratto scaduto. Firmane uno nuovo in Prezzi e sponsor → Sponsor (le CPU firmano da sole, tu scegli).'));
  grid.append(season);
  grid.append(bestJerseyCard(state, team, summary));
  wrap.append(grid);
  return wrap;
}

// Maglia più venduta: mini-kit casa col numero, una voce per riga.
// Solo merchandising dichiarato, nessun effetto sul gioco.
function bestJerseyCard(state, team, summary) {
  const card = el('section', 'card finance-best-jersey');
  card.dataset.bestSellingJersey = 'true';
  card.append(el('h4', null, 'Maglia più venduta'));
  const best = summary.bestSellingJersey;
  if (!best) {
    card.append(el('p', 'muted',
      'Nessuna maglia in evidenza: la rosa è vuota, le vendite ripartono con i primi giocatori.'));
    return card;
  }
  const row = el('article', 'card market-row finance-best-jersey-row');
  try {
    const art = el('span', 'finance-best-jersey-kit');
    art.setAttribute('aria-hidden', 'true');
    art.style.cssText = 'display:inline-flex;width:56px;height:54px;flex:0 0 auto';
    art.innerHTML = kitSvg(team, 'home', {
      number: best.number ?? undefined,
      captain: best.playerId ? isCaptain(team, best.playerId) : false,
      championPatch: summary.championPatchSeason === state.season
        ? summary.championPatchSeason : false,
      label: `Maglia casa numero ${best.number ?? ''} di ${best.playerName}`,
    });
    const svg = art.querySelector('svg');
    if (svg) svg.style.cssText = 'width:100%;height:100%;display:block';
    row.append(art);
  } catch { /* il testo sotto resta completo senza mini-kit */ }
  const text = el('div', 'market-row-text');
  text.append(
    el('strong', null, `#${best.number ?? '—'} ${best.playerName}`),
    el('small', null, `${best.role}${best.overall ? ` · overall ${best.overall}` : ''}`),
    el('small', null, `Indice vendite maglia: ${Number(best.score).toLocaleString(currentLocale())}`),
    el('small', null, 'Stima da overall, ruolo, età e risultati: guida solo il merchandising.'),
  );
  row.append(text);
  card.append(row);
  return card;
}

function ledgerPanel(state, team, summary) {
  const wrap = el('div', 'management-panel');
  const card = el('section', 'card');
  card.append(el('h4', null, 'Movimenti recenti'));
  card.append(el('p', 'muted',
    `Stagione: entrate ${formatMoney(summary.seasonIncome)}, uscite ${formatMoney(summary.seasonExpenses)}, saldo ${formatMoney(summary.seasonBalance)}.`));
  const list = el('div', 'market-list market-scroll-list');
  list.setAttribute('aria-label', 'Movimenti finanziari recenti');
  const entries = [...team.finance.ledger].reverse();
  if (!entries.length) list.append(el('p', 'muted', 'Nessun movimento registrato: i primi arrivano con la prima partita e il primo Continua.'));
  for (const entry of entries) {
    const row = el('article', 'card market-row');
    const text = el('div', 'market-row-text');
    text.append(
      el('strong', null, entry.label),
      el('small', null, `Stagione ${entry.season}${entry.week ? ` · settimana ${entry.week}` : ''} · cassa dopo: ${formatMoney(entry.cashAfter)}`),
    );
    const amount = el('strong', entry.amount >= 0 ? 'finance-positive' : 'finance-negative',
      `${entry.amount >= 0 ? '+' : ''}${formatMoney(entry.amount)}`);
    row.append(text, amount);
    list.append(row);
  }
  card.append(list);
  wrap.append(card);
  return wrap;
}

// Lancio divisa alternativa: costo ed effetti dichiarati prima,
// una voce per riga, pulsante grande (market-row-action, mobile a
// tutta larghezza). Stessa spesa/effetto delle CPU ricche.
function alternateLaunchRow(ctx, team, summary, refresh, status) {
  const state = ctx.state;
  const launch = alternateLaunchStatus(state, team);
  const row = el('article', 'card market-row finance-alternate-launch');
  row.dataset.alternateLaunch = 'true';
  const text = el('div', 'market-row-text');
  text.append(el('strong', null, 'Lancio divisa alternativa'));
  if (launch.active) {
    text.append(
      el('small', null, `Campagna attiva dal ${launch.launchSeason}: merchandising partita +${launch.bonusPct}% questa stagione.`),
      el('small', null, 'Decadimento: +18% anno del lancio · +12% il successivo · +6% il terzo.'),
      el('small', null, `Nuovo lancio possibile dal ${launch.nextAvailableSeason} (una campagna per volta).`),
    );
  } else {
    text.append(
      el('small', null, `Costo una tantum: ${formatMoney(launch.cost)} di cassa (cassa attuale ${formatMoney(summary.cash)}).`),
      el('small', null, 'Effetto merchandising partita: +18% stagione del lancio.'),
      el('small', null, 'Poi +12% la stagione successiva e +6% la terza, poi normale.'),
      el('small', null, 'Le CPU con cassa ricca possono lanciarla in offseason alle stesse condizioni.'),
    );
  }
  const button = el('button', 'button primary market-row-action',
    launch.active ? 'Campagna attiva' : `Lancia · ${formatMoney(launch.cost)}`);
  button.type = 'button';
  button.dataset.alternateLaunchButton = 'true';
  button.disabled = launch.active || Boolean(state.liveMatch)
    || summary.cash < launch.cost;
  button.setAttribute('aria-label', launch.active
    ? 'Lancio divisa alternativa: campagna già attiva'
    : `Lancia la divisa alternativa per ${formatMoney(launch.cost)}`);
  if (!launch.active && summary.cash < launch.cost) {
    text.append(el('small', null, 'Cassa insufficiente per il lancio.'));
  }
  if (state.liveMatch) {
    text.append(el('small', null, 'Partita in corso: il lancio si fa fuori dal live.'));
  }
  button.addEventListener('click', async () => {
    if (!await showConfirmDialog({
      title: 'Lanciare la divisa alternativa?',
      message: `Spendi ${formatMoney(launch.cost)} di cassa ora. Merchandising partita `
        + '+18% questa stagione, +12% la prossima, +6% la terza. '
        + 'Finché la campagna è attiva non puoi rilanciarla.',
      confirmLabel: `Lancia · ${formatMoney(launch.cost)}`,
      opener: button,
    })) return;
    const result = launchAlternateKit(state, team);
    refresh(result.ok
      ? `Divisa alternativa lanciata: −${formatMoney(result.cost)} di cassa, merchandising partita +18% questa stagione.`
      : result.reason);
    if (!result.ok && status) status.textContent = result.reason;
  });
  row.append(text, button);
  return row;
}

function sponsorPanel(ctx, team, summary, refresh, status) {
  const state = ctx.state;
  const wrap = el('div', 'management-panel');
  const grid = el('div', 'management-grid');

  const prices = el('section', 'card');
  prices.append(el('h4', null, 'Prezzi'));
  const attendance = expectedAttendance(state, team);
  const estimate = el('p', null,
    `A ${summary.ticketPrice} €: circa ${attendance.toLocaleString(currentLocale())} spettatori, ` +
    `${formatMoney(attendance * summary.ticketPrice / 1e6 * summary.incomeMultiplier)} di biglietti a partita in casa. ` +
    'Prezzo alto = più incasso per spettatore, meno pubblico e meno merch/servizi.');
  const sliderLabel = el('label', 'market-slider');
  sliderLabel.append(labelWithInfo('Prezzo biglietto (€)',
    'Lo imposti tu: prezzo basso = stadio più pieno, prezzo alto = più incasso a spettatore ma meno pubblico e meno merch/servizi. Vincere porta più gente a parità di prezzo.'));
  const slider = el('input');
  slider.type = 'range';
  slider.min = '20';
  slider.max = '120';
  slider.step = '5';
  slider.value = String(summary.ticketPrice);
  slider.setAttribute('aria-label', 'Prezzo biglietto in euro');
  const output = el('output', null, `${summary.ticketPrice} €`);
  slider.addEventListener('input', () => { output.textContent = `${slider.value} €`; });
  slider.addEventListener('change', () => {
    const price = setTicketPrice(state, team, Number(slider.value));
    refresh(`Prezzo biglietto impostato a ${price} €.`);
  });
  sliderLabel.append(slider, output);
  prices.append(estimate, sliderLabel);
  const merchWrap = el('div', 'chip-group');
  merchWrap.setAttribute('role', 'group');
  merchWrap.setAttribute('aria-label', 'Livello merchandising');
  for (const item of MERCH_LEVELS) {
    const { level, label } = item;
    const button = el('button', 'chip market-chip',
      `${label} · ${formatMoney(item.annualCost)}/anno`);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(summary.merchLevel === level));
    button.addEventListener('click', () => {
      setMerchLevel(state, team, level);
      refresh(`Merchandising: ${label}. Incasso partita aggiornato.`);
    });
    merchWrap.append(button);
  }
  const merchLabel = el('p', 'muted label-with-info');
  merchLabel.append(el('span', null, 'Livello merchandising allo stadio:'),
    infoTooltip('Merchandising',
      'Costo annuo dichiarato per livello, a rate settimanali: base 0,20 M€, curato 0,50 M€, spinto 1,20 M€. Livello alto vende di più a ogni partita in casa: lo spinto conviene solo con presenze alte.'));
  prices.append(merchLabel, merchWrap);
  prices.append(alternateLaunchRow(ctx, team, summary, refresh, status));

  const sponsors = el('section', 'card');
  sponsors.append(el('h4', null, 'Sponsor'));
  const canChange = ['offseason-draft', 'offseason-free-agency', 'preseason', 'season-end'].includes(state.phase);
  sponsors.append(el('p', 'muted', canChange
    ? 'Contratto da 2 a 4 anni a seconda dell\'offerta, scalate su vittorie e playoff attesi. Anticipo 15% come acconto: incassato subito e detratto dalle rate della prima stagione. Uscita anticipata: penale 30% del residuo.'
    : 'Lo sponsor si cambia in offseason: a stagione in corso restano rate e bonus di quello attuale.'));
  if (summary.sponsor.id) {
    sponsors.append(el('p', null,
      `Attuale: ${summary.sponsor.name} fino al ${summary.sponsor.contract?.endSeason ?? '—'} · penale di uscita ora ${formatMoney(summary.sponsorExitPenalty)}${summary.sponsor.contract?.grace ? ' · grazia migrazione' : ''}.`));
  } else {
    sponsors.append(el('p', null, 'Nessuno sponsor attivo: contratto scaduto, firma ora.'));
  }
  const list = el('div', 'market-list');
  for (const offer of sponsorOffers(state, team)) {
    const current = summary.sponsor.id === offer.id
      && summary.sponsor.contract?.endSeason >= state.season;
    const row = el('article', 'card market-row');
    const text = el('div', 'market-row-text');
    text.append(
      el('strong', null, `${offer.name}${current ? ' · attuale' : ''}`),
      el('small', null, `${formatMoney(offer.annual * summary.incomeMultiplier)}/anno per ${offer.years} anni · anticipo-acconto ${formatMoney(offer.advance)} · bonus vittoria ${formatMoney(offer.winBonus * summary.incomeMultiplier)} · bonus playoff ${formatMoney(offer.playoffBonus * summary.incomeMultiplier)} · valore atteso ${formatMoney(offer.expectedValue)}/anno. ${offer.description}`),
    );
    const choose = el('button', 'button market-row-action', current ? 'Attuale' : 'Firma');
    choose.type = 'button';
    choose.disabled = current || !canChange;
    choose.setAttribute('aria-label', `Firma sponsor ${offer.name}`);
    choose.addEventListener('click', () => {
      if (chooseSponsor(state, team, offer.id)) refresh(`Sponsor firmato: ${offer.name} per ${offer.years} anni. Anticipo-acconto incassato e detratto dalle rate.`);
      else status.textContent = 'Cambio sponsor non possibile ora.';
    });
    row.append(text, choose);
    list.append(row);
  }
  sponsors.append(list);
  wrap.append(renderTabs('Prezzi e sponsor', [
    { label: 'Prezzi', content: prices },
    { label: 'Sponsor', content: sponsors },
  ], 'management-subtabs', { preserveKey: 'finanze-prezzi-sponsor' }));
  return wrap;
}

// Stato locale della pagina Contratti: resta durante la sessione,
// cosi filtro/ordinamento/ricerca/scroll non si perdono dopo un
// rinnovo o tornando sulla pagina.
const contractsView = {
  filter: null, // null = prima apertura: In scadenza se ce ne sono
  sort: 'scadenza',
  query: '',
  scrollTop: 0,
};

function contractYears(player) {
  return player.contract?.yearsLeft ?? 0;
}
function contractSalary(player) {
  return player.contract?.salary ?? 0;
}
function expiryLabel(years) {
  if (years <= 1) return 'Ultimo anno';
  if (years === 2) return 'Tra 2 anni';
  return `Tra ${years} anni`;
}


// Pianificatore ristrutturazioni: importo parziale, obiettivo di
// spazio cap e conseguenze aggregate prima di confermare. La
// stessa restructureQuote del motore alimenta anteprima e
// conferma, così cassa/cap/impegnato futuro non possono divergere.
function openRestructurePlanner(ctx, team, player, refresh, opener, initialVoid = false) {
  const state = ctx.state;
  const probes = {
    standard: restructureQuote(state, team, player, null, { voidYear: false }),
    void: restructureQuote(state, team, player, null, { voidYear: true }),
  };
  let voidYear = initialVoid && probes.void.ok ? true : probes.standard.ok ? false : true;
  const dialog = document.createElement('dialog');
  dialog.className = 'message-dialog restructure-dialog';
  dialog.setAttribute('aria-labelledby', 'restructure-dialog-title');
  const card = el('div', 'message-dialog-card restructure-card');
  const title = el('h2', null, `Pianifica ristrutturazione: ${player.name}`);
  title.id = 'restructure-dialog-title';
  const intro = el('p', 'message-dialog-text',
    'Converti solo quanto serve: il bonus esce subito dalla cassa e rientra come quota cap negli anni di spalmo. Guardrail: massimo 10% del cap convertito per squadra a stagione e spalmo minimo 3 anni, stessa regola per le CPU. Con anno void la durata vera non cambia e la quota void resta dead money sul cap anche se non rinnova.');
  const formula = el('div', 'restructure-formulas');
  formula.setAttribute('role', 'radiogroup');
  formula.setAttribute('aria-label', 'Formula di ristrutturazione');
  const formulaInputs = {};
  for (const [value, label] of [
    ['standard', 'Spalma sugli anni rimasti'],
    ['void', 'Aggiungi anno void'],
  ]) {
    const probe = probes[value];
    const row = el('label', 'message-dialog-choice restructure-formula');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'restructure-formula';
    input.value = value;
    input.checked = voidYear === (value === 'void');
    input.disabled = !probe.ok;
    const text = el('span');
    text.append(
      el('strong', null, probe.ok ? `${label} (${probe.spreadYears} anni)` : label),
      el('small', null, probe.ok
        ? `Massimo ${formatMoney(probe.maxAmount)} · libera fino a ${formatMoney(probe.capSpaceDelta)} di spazio squadra`
        : probe.reason),
    );
    row.append(input, text);
    formula.append(row);
    formulaInputs[value] = input;
    input.addEventListener('change', () => {
      voidYear = value === 'void';
      syncAmount(amountForTarget());
    });
  }
  const targetLabel = el('label', 'restructure-field');
  targetLabel.append(el('span', null, 'Obiettivo spazio cap (M€)'));
  const target = document.createElement('input');
  target.type = 'number';
  target.step = '0.1';
  target.min = '0';
  target.inputMode = 'decimal';
  const currentSpace = probes[voidYear ? 'void' : 'standard'].capSpaceBefore;
  target.value = String(Math.max(0, Math.round(-currentSpace * 10) / 10));
  target.setAttribute('aria-label', 'Obiettivo spazio cap in milioni di euro');
  targetLabel.append(target);
  const amountLabel = el('label', 'restructure-field');
  amountLabel.append(el('span', null, 'Bonus da convertire (M€)'));
  const amountNumber = document.createElement('input');
  amountNumber.type = 'number';
  amountNumber.step = '0.1';
  amountNumber.min = '0.5';
  amountNumber.inputMode = 'decimal';
  amountNumber.setAttribute('aria-label', 'Bonus da convertire in milioni di euro');
  amountLabel.append(amountNumber);
  const amountRange = document.createElement('input');
  amountRange.type = 'range';
  amountRange.step = '0.1';
  amountRange.min = '0.5';
  amountRange.setAttribute('aria-label', 'Bonus da convertire');
  const presets = el('div', 'restructure-presets');
  const presetButtons = {};
  for (const [value, label] of [
    ['needed', 'Solo necessario'], ['half', 'Metà'], ['max', 'Massimo'],
  ]) {
    const button = el('button', 'button restructure-preset', label);
    button.type = 'button';
    button.addEventListener('click', () => {
      const probe = probes[voidYear ? 'void' : 'standard'];
      syncAmount(value === 'needed' ? amountForTarget()
        : value === 'half' ? probe.maxAmount / 2 : probe.maxAmount);
    });
    presets.append(button);
    presetButtons[value] = button;
  }
  const summary = el('div', 'restructure-summary');
  summary.setAttribute('aria-live', 'polite');
  const actions = el('div', 'message-dialog-actions restructure-actions');
  const cancel = el('button', 'button message-dialog-cancel', 'Annulla');
  cancel.type = 'button';
  const confirm = el('button', 'button primary', 'Ristruttura');
  confirm.type = 'button';
  actions.append(cancel, confirm);
  card.append(title, intro, formula, targetLabel, amountLabel, amountRange, presets, summary, actions);
  dialog.append(card);
  document.body.append(dialog);

  function amountForTarget() {
    const probe = probes[voidYear ? 'void' : 'standard'];
    const desired = (Number(target.value) || 0) - probe.capSpaceBefore;
    if (desired <= 0) return Math.min(probe.maxAmount, Math.max(0.5, probe.maxAmount / 2));
    const ratio = probe.amount > 0 ? probe.capSpaceDelta / probe.amount : 0;
    if (ratio <= 0) return probe.maxAmount;
    return Math.min(probe.maxAmount, Math.ceil((desired / ratio) * 102) / 100);
  }
  function syncAmount(value) {
    const probe = probes[voidYear ? 'void' : 'standard'];
    const amount = Math.max(0.5, Math.min(probe.maxAmount, Math.round((Number(value) || 0.5) * 100) / 100));
    amountNumber.max = String(probe.maxAmount);
    amountRange.max = String(probe.maxAmount);
    amountNumber.value = String(amount);
    amountRange.value = String(amount);
    renderSummary(amount);
  }
  function renderSummary(amount) {
    const quote = restructureQuote(state, team, player, amount, { voidYear });
    const lines = [
      `Bonus/cassa: ${formatMoney(quote.cashBefore)} → ${formatMoney(quote.cashAfter)}`,
      `Spazio cap squadra: ${formatMoney(quote.capSpaceBefore)} → ${formatMoney(quote.capSpaceAfter)}`,
      `Cap hit giocatore: ${formatMoney(quote.capHitBefore)} → ${formatMoney(quote.capHitAfter)}`,
      `Tetto stagionale: convertiti ${formatMoney(quote.seasonConvertedBefore)} → ${formatMoney(quote.seasonConvertedAfter)} su ${formatMoney(quote.seasonLimit)} · restano ${formatMoney(quote.seasonRemainingAfter)}`,
      ...quote.future.map((row) => `Impegnato ${row.season}: ${formatMoney(row.committedBefore)} → ${formatMoney(row.committedAfter)} su cap ${formatMoney(row.cap)} · spazio ${formatMoney(row.capSpaceAfter)}`),
      `Quote bonus: ${quote.schedule.map((entry) => `${entry.season}${entry.voidYear ? ' void' : ''} ${formatMoney(entry.quota)}`).join(' · ')}`,
    ];
    if (quote.capSpaceDelta < 0.05) {
      lines.push('Attenzione: questo contratto è fuori dai 53 cap hit conteggiati, quindi lo spazio squadra immediato quasi non cambia.');
    }
    summary.replaceChildren(...lines.map((line) => el('p', 'restructure-summary-line', line)));
    for (const warning of quote.warnings) {
      summary.append(el('p', 'restructure-warning', `⚠️ ${warning}`));
    }
    if (!quote.ok) summary.append(el('p', 'restructure-warning', quote.reason));
    confirm.disabled = !quote.ok || quote.amount < 0.5;
    confirm.textContent = quote.ok
      ? `Ristruttura ${formatMoney(quote.amount)}`
      : 'Ristruttura';
    dialog.dataset.restructureAmount = String(quote.amount);
    dialog.dataset.restructureVoid = String(voidYear);
  }
  target.addEventListener('input', () => syncAmount(amountForTarget()));
  amountNumber.addEventListener('input', () => syncAmount(amountNumber.value));
  amountRange.addEventListener('input', () => syncAmount(amountRange.value));
  const close = () => {
    if (dialog.open) dialog.close();
    dialog.remove();
    opener?.focus?.();
  };
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
  confirm.addEventListener('click', () => {
    const amount = Number(amountNumber.value) || 0;
    const result = restructureContract(state, team.id, player.id, { amount, voidYear });
    close();
    refresh(result.ok
      ? `${player.name} ristrutturato${result.quote.voidYear ? ` con anno void ${result.quote.voidSeason}` : ''}: bonus ${formatMoney(result.quote.amount)}, spazio cap ${formatMoney(result.quote.capSpaceBefore)} → ${formatMoney(result.quote.capSpaceAfter)}, cassa ${formatMoney(result.quote.cashAfter)}.`
      : result.reason);
  });
  syncAmount(amountForTarget());
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  cancel.focus();
}

function contractsPanel(ctx, team, summary, refresh) {
  const state = ctx.state;
  const wrap = el('div', 'management-panel');
  const roster = [...team.roster];
  const starters = starterIds(team);
  const expiring = roster.filter((player) => contractYears(player) <= 1);
  const withinTwo = roster.filter((player) => contractYears(player) <= 2);
  const expiringPayroll = expiring.reduce((sum, player) => sum + contractSalary(player), 0);
  if (contractsView.filter === null) {
    contractsView.filter = expiring.length ? 'scadenza' : 'tutti';
  }

  const players = el('section', 'card contracts-card');
  const heading = el('div', 'contracts-heading');
  heading.append(
    el('h4', null, 'Contratti giocatori'),
    el('p', 'muted contracts-cap-note',
      `Salary cap obbligatorio ${formatMoney(summary.cap)} · spazio ${formatMoney(summary.capSpace)} · cap ${summary.growthRates.cap} ogni anno, introiti ${summary.growthRates.income} ogni anno, diritti TV base ${formatMoney(summary.tvBaseAnnual)}.`),
  );
  players.append(heading);

  // Sintesi immediata: la domanda "chi scade?" ha risposta in alto,
  // senza scorrere la rosa né cercare sotto Staff.
  const stats = el('div', 'contracts-stats');
  const stat = (label, value, detail, urgent = false) => {
    const item = el('div', `contracts-stat${urgent ? ' is-urgent' : ''}`);
    item.append(el('span', null, label), el('strong', null, value), el('small', null, detail));
    return item;
  };
  stats.append(
    stat('In scadenza', String(expiring.length),
      expiring.length ? `${formatMoney(expiringPayroll)}/anno da decidere` : 'nessun rinnovo urgente',
      expiring.length > 0),
    stat('Entro 2 anni', String(withinTwo.length),
      `${formatMoney(withinTwo.reduce((sum, player) => sum + contractSalary(player), 0))}/anno complessivi`),
    stat('Monte stipendi', formatMoney(summary.payroll), `${roster.length} giocatori in rosa`),
    stat(summary.cap === null ? 'Cassa' : 'Spazio cap',
      formatMoney(summary.cap === null ? summary.cash : summary.capSpace),
      summary.cap === null ? 'margine per i rinnovi' : `monte cap ${formatMoney(summary.capPayroll)} · dead money ${formatMoney(summary.deadMoney)}`),
  );
  players.append(stats);
  players.append(el('p', 'muted contracts-help',
    'Chi è nell’ultimo anno è evidenziato e si può estendere subito con Estendi. Ristruttura converte stipendio in bonus pagato in cassa e spalmato sul cap, con opzione anno void. ★ = titolare scelto. 📈 = potenziale stimato: tocca l’icona per la forchetta dello scout.'));
  const usage = restructureUsage(state, team);
  const planner = el('section', 'restructure-planner');
  planner.append(
    el('h5', null, 'Pianificatore ristrutturazioni'),
    el('p', 'muted restructure-usage',
      `Guardrail stagionale: convertiti ${formatMoney(usage.converted)} su ${formatMoney(usage.limit)} (10% del cap) · restano ${formatMoney(usage.remaining)} · ${usage.count} contratti. Spalmo minimo 3 anni, stessa regola per le CPU.`),
  );
  const suggestions = restructureSuggestions(state, team, { limit: 3 });
  if (suggestions.length) {
    planner.append(el('p', 'muted', 'Contratti più efficienti (spalmo lungo, quota futura bassa):'));
    const list = el('div', 'restructure-suggestions');
    for (const { player, voidYear, quote } of suggestions) {
      const button = el('button', 'button restructure-suggestion',
        `${player.name} · ${quote.spreadYears} anni${voidYear ? ' void' : ''} · libera fino a ${formatMoney(quote.capSpaceDelta)}`);
      button.type = 'button';
      button.addEventListener('click', () => openRestructurePlanner(ctx, team, player, refresh, button, voidYear));
      list.append(button);
    }
    planner.append(list);
  } else {
    planner.append(el('p', 'muted', usage.remaining < 0.5
      ? 'Tetto stagionale raggiunto: nuove ristrutturazioni dalla prossima stagione.'
      : 'Nessun contratto ristrutturabile ora con spalmo di almeno 3 anni e cassa sufficiente.'));
  }
  players.append(planner);

  const deadMoneyRows = deadMoneyBySeason(team, state.season);
  if (deadMoneyRows.length) {
    const line = el('p', 'muted contracts-dead-money');
    line.append(el('span', null, 'Dead money: '));
    deadMoneyRows.forEach((row, index) => {
      if (index) line.append(el('span', null, ' · '));
      const segment = el('span', 'contracts-dead-money-season');
      segment.append(el('span', null, `${row.season}: ${formatMoney(row.total)}`),
        deadMoneyTooltip(row));
      line.append(segment);
    });
    line.append(el('span', null, '.'));
    players.append(line);
  }
  const controls = el('div', 'contracts-controls');
  const filters = el('div', 'chip-group contracts-filters');
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', 'Filtro contratti per scadenza');
  const filterDefs = [
    ['scadenza', `In scadenza (${expiring.length})`],
    ['due-anni', `Entro 2 anni (${withinTwo.length})`],
    ['tutti', `Tutti (${roster.length})`],
    ['rookie', `Rookie (${roster.filter((player) => player.contract?.type === 'rookie').length})`],
  ];
  const filterButtons = new Map();
  for (const [value, label] of filterDefs) {
    const button = el('button', 'chip market-chip contracts-filter', label);
    button.type = 'button';
    button.dataset.contractFilter = value;
    button.setAttribute('aria-pressed', String(contractsView.filter === value));
    button.addEventListener('click', () => {
      contractsView.filter = value;
      contractsView.scrollTop = 0;
      renderRows();
    });
    filterButtons.set(value, button);
    filters.append(button);
  }

  const searchLabel = el('label', 'contracts-search');
  searchLabel.append(el('span', null, 'Cerca'));
  const search = el('input');
  search.type = 'search';
  search.value = contractsView.query;
  search.placeholder = 'Nome o ruolo…';
  search.setAttribute('aria-label', 'Cerca giocatore nei contratti');
  search.addEventListener('input', () => {
    contractsView.query = search.value;
    contractsView.scrollTop = 0;
    renderRows();
  });
  searchLabel.append(search);

  const sortLabel = el('label', 'contracts-sort');
  sortLabel.append(el('span', null, 'Ordina per'));
  const sort = el('select');
  sort.setAttribute('aria-label', 'Ordina contratti');
  for (const [value, label] of [
    ['scadenza', 'Scadenza'],
    ['stipendio', 'Stipendio'],
    ['overall', 'Overall'],
    ['potenziale', 'Potenziale'],
    ['eta', 'Età'],
    ['nome', 'Nome'],
  ]) {
    const option = el('option', null, label);
    option.value = value;
    option.selected = contractsView.sort === value;
    sort.append(option);
  }
  sort.addEventListener('change', () => {
    contractsView.sort = sort.value;
    contractsView.scrollTop = 0;
    renderRows();
  });
  sortLabel.append(sort);
  controls.append(filters, searchLabel, sortLabel);
  players.append(controls);

  const result = el('p', 'muted contracts-result');
  result.setAttribute('aria-live', 'polite');
  players.append(result);

  const scroll = el('div', 'contracts-table-scroll');
  scroll.tabIndex = 0;
  scroll.setAttribute('aria-label', 'Tabella contratti giocatori');
  scroll.addEventListener('scroll', () => { contractsView.scrollTop = scroll.scrollTop; });
  const table = el('table', 'contracts-table');
  const colgroup = el('colgroup');
  for (const width of ['25%', '7%', '7%', '9%', '7%', '15%', '15%', '15%']) {
    const col = el('col');
    col.style.width = width;
    colgroup.append(col);
  }
  const thead = el('thead');
  const headRow = el('tr');
  for (const [label, className, shortLabel] of [
    ['Giocatore', ''], ['Ruolo', 'contracts-center'], ['OVR', 'contracts-center'],
    ['Potenziale', 'contracts-center', 'Pot.'], ['Età', 'contracts-center'], ['Scadenza', 'contracts-center'],
    ['Cap hit', 'contracts-right'], ['Azione', 'contracts-right'],
  ]) {
    const th = el('th', `${className}${shortLabel ? ' has-short-label' : ''}`.trim() || null);
    th.scope = 'col';
    th.append(el('span', 'sort-label-full', label));
    if (shortLabel) th.append(el('span', 'sort-label-short', shortLabel));
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = el('tbody');
  table.append(colgroup, thead, tbody);
  scroll.append(table);
  players.append(scroll);

  function visiblePlayers() {
    const query = contractsView.query.trim().toLocaleLowerCase(currentLocale());
    const filtered = roster.filter((player) => {
      if (contractsView.filter === 'scadenza' && contractYears(player) > 1) return false;
      if (contractsView.filter === 'due-anni' && contractYears(player) > 2) return false;
      if (contractsView.filter === 'rookie' && player.contract?.type !== 'rookie') return false;
      if (!query) return true;
      return `${player.name} ${player.role}`.toLocaleLowerCase(currentLocale()).includes(query);
    });
    const byName = (a, b) => a.name.localeCompare(b.name, currentLocale());
    const sorters = {
      scadenza: (a, b) => contractYears(a) - contractYears(b)
        || contractSalary(b) - contractSalary(a) || byName(a, b),
      stipendio: (a, b) => contractSalary(b) - contractSalary(a)
        || contractYears(a) - contractYears(b) || byName(a, b),
      overall: (a, b) => b.overall - a.overall
        || contractYears(a) - contractYears(b) || byName(a, b),
      potenziale: (a, b) => (b.potential ?? b.overall) - (a.potential ?? a.overall)
        || b.overall - a.overall || byName(a, b),
      eta: (a, b) => b.age - a.age || contractYears(a) - contractYears(b) || byName(a, b),
      nome: byName,
    };
    return filtered.sort(sorters[contractsView.sort] || sorters.scadenza);
  }

  function renderRows() {
    for (const [value, button] of filterButtons) {
      button.setAttribute('aria-pressed', String(contractsView.filter === value));
    }
    const visible = visiblePlayers();
    const visiblePayroll = visible.reduce((sum, player) => sum + contractSalary(player), 0);
    result.textContent = visible.length
      ? `Mostro ${visible.length} di ${roster.length} giocatori · monte selezionato ${formatMoney(visiblePayroll)}/anno.`
      : 'Nessun giocatore con questi criteri.';
    tbody.replaceChildren();
    if (!visible.length) {
      const row = el('tr');
      const cell = el('td', 'contracts-empty',
        contractsView.query
          ? 'Nessun nome o ruolo corrisponde alla ricerca.'
          : 'Nessun contratto in questa fascia.');
      cell.colSpan = 8;
      row.append(cell);
      tbody.append(row);
    }
    for (const player of visible) {
      const years = contractYears(player);
      const row = el('tr', years <= 1 ? 'is-expiring' : years === 2 ? 'is-soon' : null);
      row.dataset.contractPlayer = player.id;
      const nameCell = el('td', 'contracts-player');
      const isStarter = starters.has(player.id);
      const link = el('a', null, `${isStarter ? '★ ' : ''}${player.name}`);
      link.href = `#/giocatore/${encodeURIComponent(player.id)}`;
      link.setAttribute('aria-label',
        `Scheda di ${player.name}, ${player.role} ${player.overall}${isStarter ? ', titolare scelto' : ''}, contratto ${expiryLabel(years).toLocaleLowerCase(currentLocale())}`);
      nameCell.append(link, el('small', null,
        player.contract?.type === 'rookie' ? '· Rookie' : '· Veterano'));
      const expiryCell = el('td', 'contracts-center');
      expiryCell.append(el('span',
        `contracts-expiry${years <= 1 ? ' is-urgent' : years === 2 ? ' is-soon' : ''}`,
        expiryLabel(years)));
      const actionCell = el('td', 'contracts-right contracts-action');
      const actions = el('div', 'contracts-actions');
      const control = renewalControl(ctx, team, player, (message) => {
        refresh(message);
        const next = document.querySelector(
          `[data-contract-player="${CSS.escape(player.id)}"] .renewal-control .button, ` +
          `[data-contract-player="${CSS.escape(player.id)}"] a`);
        next?.focus();
      });
      if (control.childElementCount) actions.append(control);
      const quote = restructureQuote(state, team, player);
      const voidQuote = restructureQuote(state, team, player, null, { voidYear: true });
      const bestQuote = [quote, voidQuote]
        .find((candidate) => candidate.ok && candidate.capSavings >= 0.5);
      if (bestQuote) {
        const button = el('button', 'button contracts-restructure', 'Ristruttura');
        button.type = 'button';
        button.setAttribute('aria-label',
          `Ristruttura contratto di ${player.name}: liberi fino a ${formatMoney(bestQuote.capSavings)} di cap`);
        button.addEventListener('click', () => openRestructurePlanner(ctx, team, player, refresh, button, bestQuote.voidYear));
        actions.append(button);
      }
      if (actions.childElementCount) actionCell.append(actions);
      else actionCell.append(el('span', 'muted contracts-no-action', '—'));
      row.append(
        nameCell,
        el('td', 'contracts-center contracts-role', player.role),
        el('td', 'contracts-center contracts-number', String(player.overall)),
        (() => {
          const cell = el('td', 'contracts-center potential-cell');
          cell.append(potentialTooltip(
            player, potentialEstimate(team, player), team.staff?.scout?.level ?? 3));
          return cell;
        })(),
        el('td', 'contracts-center contracts-number', String(player.age)),
        expiryCell,
        (() => {
          const cell = el('td', 'contracts-right contracts-number contracts-cap-hit');
          cell.append(
            el('span', null, formatMoney(contractCapHit(player, state.season))),
            el('small', null,
              `stip. ${formatMoney(contractSalary(player))} · gar. ${formatMoney(guaranteedRemaining(player))}`),
          );
          return cell;
        })(),
        actionCell,
      );
      tbody.append(row);
    }
    scroll.scrollTop = contractsView.scrollTop;
  }
  renderRows();

  const staff = el('section', 'card');
  staff.append(el('h4', null, `Staff · ${formatMoney(summary.staffPayroll)}/anno`));
  const staffList = el('ul', 'compact-list');
  for (const role of STAFF_ROLES) {
    const member = team.staff[role.id];
    const badges = [
      member.interim ? 'INTERIM' : null,
      member.retiring ? 'ULTIMA STAGIONE · ritiro annunciato' : null,
      member.contract?.endSeason === state.season ? 'IN SCADENZA' : null,
    ].filter(Boolean).join(' · ');
    staffList.append(el('li', null,
      `${role.icon} ${role.label}: ${member.name}, livello ${member.level}/5 · ${member.age} anni · ${formatMoney(staffSalary(member, role.id, state))}/anno · contratto fino al ${member.contract?.endSeason ?? '—'}${badges ? ` · ${badges}` : ''}`));
  }
  staff.append(staffList);
  staff.append(el('p', 'muted', 'Candidati, rinnovi e cambi staff in Allenamento → Staff: stipendio bloccato in contratto, a rate settimanali, fuori dal cap.'));
  wrap.append(renderTabs('Contratti', [
    { label: expiring.length ? `Giocatori (${expiring.length} in scadenza)` : 'Giocatori', content: players },
    { label: 'Staff', content: staff },
  ], 'management-subtabs', { preserveKey: 'finanze-contratti' }));
  return wrap;
}
