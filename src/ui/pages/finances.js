// Pagina Finanze: cap libero o salary cap 130 scelto a inizio carriera.
// Tab Panoramica / Bilancio / Prezzi e sponsor / Contratti, card
// affiancate e liste con scroll interno: poco scrolling di pagina.
import { el } from '../components/team-badge.js';
import { renderTabs } from '../components/tabs.js';
import { renewalControl } from '../components/renewal-dialog.js';
import { infoTooltip, labelWithInfo } from '../components/info-tooltip.js';
import { userTeam } from '../../state/game-state.js';
import { STAFF_ROLES } from '../../engine/management.js';
import {
  SPONSOR_OFFERS, chooseSponsor, expectedAttendance, financeSummary,
  formatMoney, setMerchLevel, setTicketPrice, staffSalary,
} from '../../engine/finances.js';

function metric(label, value) {
  const row = el('div', 'management-metric');
  row.append(el('span', null, label), el('strong', null, String(value)));
  return row;
}

export function renderFinances(root, ctx) {
  const state = ctx.state;
  const team = userTeam(state);
  const summary = financeSummary(state, team);
  root.append(el('h2', null, 'Finanze'));
  const status = el('p', 'management-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const capText = summary.cap === null
    ? 'cap libero'
    : `salary cap ${formatMoney(summary.cap)} · spazio cap ${formatMoney(summary.capSpace)}${summary.overCap ? ' · sopra il cap: rientra in preseason' : ''}`;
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
  ], 'management-tabs market-tabs'));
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
    metric(summary.cap === null ? 'Modalità cap' : 'Salary cap',
      summary.cap === null ? 'Cap libero' : formatMoney(summary.cap)),
    metric(summary.cap === null ? 'Monte cap (top 53)' : 'Spazio cap',
      summary.cap === null ? formatMoney(summary.capPayroll) : formatMoney(summary.capSpace)),
    metric('Staff/anno', formatMoney(summary.staffPayroll)),
  );
  cash.append(metrics);
  cash.append(el('p', 'muted',
    'Entrate settimanali: diritti TV e rata sponsor. Uscite: stipendi giocatori e staff a rate, manutenzione, interessi se sei in rosso. ' +
    'Biglietti, merch e servizi arrivano a ogni partita in casa. ' +
    (summary.cap === null
      ? 'Modalità cap libero scelta a inizio carriera: nessun tetto, freno cassa.'
      : `Il cap conta i 53 contratti di rosa più cari (ora ${formatMoney(summary.capPayroll)}); practice squad e staff sono fuori.`)));
  grid.append(cash);

  const season = el('section', 'card');
  season.append(el('h4', null, `Stagione ${state.season}`));
  const seasonMetrics = el('div', 'management-metrics opponent-metrics');
  seasonMetrics.append(
    metric('Entrate stagione', formatMoney(summary.seasonIncome)),
    metric('Uscite stagione', formatMoney(summary.seasonExpenses)),
    metric('Saldo stagione', `${summary.seasonBalance >= 0 ? '+' : ''}${formatMoney(summary.seasonBalance)}`),
    metric('Spettatori medi', summary.averageAttendance ? summary.averageAttendance.toLocaleString('it-IT') : '—'),
    metric('Prezzo biglietto', `${summary.ticketPrice} €`),
    metric('Contratti in scadenza', summary.expiring),
  );
  season.append(seasonMetrics);
  season.append(el('p', 'muted',
    `Sponsor: ${summary.sponsor.name}, ${formatMoney(summary.sponsor.annual * summary.incomeMultiplier)}/anno + bonus vittoria ${formatMoney(summary.sponsor.winBonus * summary.incomeMultiplier)} e playoff ${formatMoney(summary.sponsor.playoffBonus * summary.incomeMultiplier)}.`));
  grid.append(season);
  wrap.append(grid);
  return wrap;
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

function sponsorPanel(ctx, team, summary, refresh, status) {
  const state = ctx.state;
  const wrap = el('div', 'management-panel');
  const grid = el('div', 'management-grid');

  const prices = el('section', 'card');
  prices.append(el('h4', null, 'Prezzi'));
  const attendance = expectedAttendance(state, team);
  const estimate = el('p', null,
    `A ${summary.ticketPrice} €: circa ${attendance.toLocaleString('it-IT')} spettatori, ` +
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
  for (const [level, label] of [[1, 'Merch base'], [2, 'Merch curato'], [3, 'Merch spinto']]) {
    const button = el('button', 'chip market-chip', label);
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
      'Investimento nel negozio: livello alto costa di più ma vende di più a ogni partita in casa, soprattutto se vinci. L\'incasso arriva con biglietti e servizi.'));
  prices.append(merchLabel, merchWrap);

  const sponsors = el('section', 'card');
  sponsors.append(el('h4', null, 'Sponsor'));
  const canChange = ['offseason-draft', 'offseason-free-agency', 'preseason', 'season-end'].includes(state.phase);
  sponsors.append(el('p', 'muted', canChange
    ? 'Puoi cambiare sponsor ora: anticipo del 15% alla firma, poi rate settimanali e bonus.'
    : 'Lo sponsor si cambia in offseason: a stagione in corso restano rate e bonus di quello attuale.'));
  const list = el('div', 'market-list');
  for (const offer of SPONSOR_OFFERS) {
    const current = summary.sponsor.id === offer.id;
    const row = el('article', 'card market-row');
    const text = el('div', 'market-row-text');
    text.append(
      el('strong', null, `${offer.name}${current ? ' · attuale' : ''}`),
      el('small', null, `${formatMoney(offer.annual * summary.incomeMultiplier)}/anno · bonus vittoria ${formatMoney(offer.winBonus * summary.incomeMultiplier)} · bonus playoff ${formatMoney(offer.playoffBonus * summary.incomeMultiplier)}. ${offer.description}`),
    );
    const choose = el('button', 'button market-row-action', current ? 'Attuale' : 'Firma');
    choose.type = 'button';
    choose.disabled = current || !canChange;
    choose.setAttribute('aria-label', `Firma sponsor ${offer.name}`);
    choose.addEventListener('click', () => {
      if (chooseSponsor(state, team, offer.id)) refresh(`Sponsor firmato: ${offer.name}. Anticipo incassato.`);
      else status.textContent = 'Cambio sponsor non possibile ora.';
    });
    row.append(text, choose);
    list.append(row);
  }
  sponsors.append(list);
  wrap.append(renderTabs('Prezzi e sponsor', [
    { label: 'Prezzi', content: prices },
    { label: 'Sponsor', content: sponsors },
  ], 'management-subtabs'));
  return wrap;
}

function contractsPanel(ctx, team, summary, refresh) {
  const wrap = el('div', 'management-panel');
  const grid = el('div', 'management-grid');
  const players = el('section', 'card');
  players.append(el('h4', null, `Contratti giocatori · monte ${formatMoney(summary.payroll)}`));
  players.append(el('p', 'muted', summary.cap === null
    ? 'Cap libero: il limite è la cassa. Chi è in scadenza puoi rinnovarlo ora col pulsante Rinnova, senza aspettare la free agency.'
    : `Salary cap ${formatMoney(summary.cap)} · monte cap top 53 ${formatMoney(summary.capPayroll)} · spazio ${formatMoney(summary.capSpace)}. Firme, rinnovi, scambi e promozioni che sfondano il cap sono bloccati; contratti minimi fino a 1,2 M€ sempre ammessi.`));
  const list = el('div', 'market-list market-scroll-list');
  for (const player of [...team.roster].sort((a, b) => (b.contract?.salary ?? 0) - (a.contract?.salary ?? 0))) {
    const row = el('article', 'card market-row');
    const text = el('div', 'market-row-text');
    const link = el('a', null, `${player.name} · ${player.role} ${player.overall} · ${player.age} anni`);
    link.href = `#/giocatore/${encodeURIComponent(player.id)}`;
    text.append(link, el('small', null,
      `${player.contract?.type === 'rookie' ? 'Rookie' : 'Veterano'} · scade tra ${player.contract?.yearsLeft ?? 0} ${player.contract?.yearsLeft === 1 ? 'anno' : 'anni'}`));
    row.append(text, el('strong', null, `${formatMoney(player.contract?.salary ?? 0)}/anno`),
      renewalControl(ctx, team, player, (message) => refresh(message)));
    list.append(row);
  }
  players.append(list);

  const staff = el('section', 'card');
  staff.append(el('h4', null, `Staff · ${formatMoney(summary.staffPayroll)}/anno`));
  const staffList = el('ul', 'compact-list');
  for (const role of STAFF_ROLES) {
    const member = team.staff[role.id];
    staffList.append(el('li', null,
      `${role.icon} ${role.label}: ${member.name}, livello ${member.level}/5 · ${formatMoney(staffSalary(member, role.id))}/anno`));
  }
  staff.append(staffList);
  staff.append(el('p', 'muted', 'Candidati e cambi staff in Allenamento → Staff: livello alto costa di più a rate settimanali.'));
  const expiring = team.roster.filter((player) => (player.contract?.yearsLeft ?? 0) <= 1);
  if (expiring.length) {
    staff.append(el('h4', null, 'In scadenza'));
    const expiringList = el('ul', 'compact-list');
    for (const player of expiring.slice(0, 10)) {
      expiringList.append(el('li', null, `${player.name} (${player.role} ${player.overall}) · ${formatMoney(player.contract.salary)}/anno`));
    }
    if (expiring.length > 10) expiringList.append(el('li', null, `…e altri ${expiring.length - 10}`));
    staff.append(expiringList);
  }
  wrap.append(renderTabs('Contratti', [
    { label: 'Giocatori', content: players },
    { label: 'Staff', content: staff },
  ], 'management-subtabs'));
  return wrap;
}
