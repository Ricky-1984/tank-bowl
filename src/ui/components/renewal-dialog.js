// Modale proposta rinnovo a stagione in corso, condivisa tra
// scheda giocatore e Finanze -> Contratti. Anni e stipendio a
// chip, richiesta e probabilità in chiaro prima di proporre.
import { el } from './team-badge.js';
import { infoTooltip } from './info-tooltip.js';
import { extensionTermLimit, formatMoney, salaryCapForSeason } from '../../engine/finances.js';
import { compareButton } from './player-compare.js';
import {
  proposeRenewal, renewalAcceptanceChance, renewalDemand, renewalEligible,
} from '../../engine/market.js';

function chanceLabel(chance) {
  if (chance >= 0.75) return 'alta';
  if (chance >= 0.45) return 'media';
  return 'bassa';
}

// Pulsante "Rinnova" + modale. onDone(message) dopo proposta
// accettata/rifiutata: la pagina salva e si aggiorna restando
// dov'era (tab preservata dal refresh centrale).
export function renewalControl(ctx, team, player, onDone) {
  const wrap = el('span', 'renewal-control');
  if (!renewalEligible(ctx.state, team, player)) return wrap;
  const button = el('button', 'button market-row-action', 'Estendi');
  button.type = 'button';
  button.disabled = Boolean(ctx.state.liveMatch);
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-label',
    `Proponi estensione a ${player.name}, ora ${formatMoney(player.contract.salary)}/anno`);
  wrap.append(button);

  const dialog = el('dialog', 'management-dialog renewal-dialog');
  dialog.setAttribute('aria-labelledby', `renewal-title-${player.id}`);
  const header = el('div', 'management-dialog-header');
  const title = el('h3', null, `Estensione ${player.name}`);
  title.id = `renewal-title-${player.id}`;
  const close = el('button', 'button', 'Chiudi');
  close.type = 'button';
  title.append(' ', infoTooltip('Estensioni',
    'L\'estensione parte dalla stagione successiva alla scadenza: stipendio corrente invariato, nuovi anni indicizzati al cap (+1,25%/anno), massimo 6 anni totali inclusi quelli rimasti. Anticipo 15% dentro lo stipendio. Se rifiuta, riprovi dopo 3 giorni.'));
  header.append(title, close);
  const body = el('div', 'management-dialog-body');
  let years = Math.min(player.age >= 33 ? 2 : player.age >= 30 ? 3 : 4, extensionTermLimit(player));
  const demand = renewalDemand(player, ctx.state, years);
  body.append(el('p', 'muted',
    `${player.role} ${player.overall} · ${player.age} anni · morale ${player.morale}. ` +
    `Ora ${formatMoney(player.contract.salary)}/anno per ${player.contract.yearsLeft} ${player.contract.yearsLeft === 1 ? 'anno' : 'anni'}: l'estensione parte dal ${ctx.state.season + player.contract.yearsLeft}. ` +
    `La sua richiesta è circa ${formatMoney(demand)}/anno indicizzato al cap. Anticipo: 15% dentro lo stipendio.`));

  let salaryFactor = 1;
  const summary = el('p', 'renewal-summary');
  summary.setAttribute('aria-live', 'polite');

  const yearsGroup = el('div', 'chip-group');
  yearsGroup.setAttribute('role', 'group');
  yearsGroup.setAttribute('aria-label', 'Durata estensione in stagioni dopo la scadenza');
  const salaryGroup = el('div', 'chip-group');
  salaryGroup.setAttribute('role', 'group');
  salaryGroup.setAttribute('aria-label', 'Stipendio offerto rispetto alla richiesta');

  const propose = el('button', 'button', 'Proponi estensione');
  propose.type = 'button';

  function currentOffer() {
    return Math.round(demand * salaryFactor * 100) / 100;
  }
  function renderSummary() {
    const salary = currentOffer();
    const chance = renewalAcceptanceChance(player, { salary, years, state: ctx.state });
    const startSeason = ctx.state.season + Math.max(1, player.contract.yearsLeft ?? 1);
    const futureCap = salaryCapForSeason(ctx.state, startSeason);
    summary.textContent =
      `Offerta: ${formatMoney(salary)}/anno indicizzato al cap per ${years} ${years === 1 ? 'stagione' : 'stagioni'} dal ${startSeason} ` +
      `(fino al ${startSeason + years - 1}), anticipo ${formatMoney(salary * 0.15)} dentro lo stipendio. ` +
      `Probabilità di accettazione: ${chanceLabel(chance)}. Cap ${startSeason}: ${formatMoney(futureCap)}; stipendio corrente invariato.`;
    propose.disabled = false;
    propose.setAttribute('aria-label',
      `Proponi a ${player.name} estensione ${formatMoney(salary)} all'anno per ${years} stagioni, probabilità ${chanceLabel(chance)}`);
  }
  function chip(group, label, pressed, onPick) {
    const item = el('button', 'chip', label);
    item.type = 'button';
    item.setAttribute('aria-pressed', String(pressed));
    item.addEventListener('click', () => {
      for (const other of group.children) other.setAttribute('aria-pressed', 'false');
      item.setAttribute('aria-pressed', 'true');
      onPick();
      renderSummary();
    });
    group.append(item);
    return item;
  }
  for (const term of [1, 2, 3, 4, 5, 6].filter((value) => value <= extensionTermLimit(player))) {
    chip(yearsGroup, `${term} ${term === 1 ? 'anno' : 'anni'}`, term === years, () => { years = term; });
  }
  for (const [factor, label] of [[0.85, '−15%'], [0.95, '−5%'], [1, 'Richiesta'], [1.1, '+10%'], [1.2, '+20%']]) {
    chip(salaryGroup, label, factor === salaryFactor, () => { salaryFactor = factor; });
  }
  body.append(
    compareButton(ctx, player.id, null, 'Confronta con la migliore alternativa del ruolo'),
    el('p', null, 'Durata estensione (stagioni dopo la scadenza):'), yearsGroup,
    el('p', null, 'Stipendio rispetto alla richiesta:'), salaryGroup,
    summary, propose,
  );
  dialog.append(header, body);
  wrap.append(dialog);

  button.addEventListener('click', () => {
    renderSummary();
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    (propose.disabled ? close : propose).focus();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => button.focus());
  propose.addEventListener('click', () => {
    const result = proposeRenewal(ctx.state, team.id, player.id,
      { salary: currentOffer(), years });
    dialog.close();
    if (!result.ok) { onDone?.(result.reason); return; }
    onDone?.(result.accepted
      ? `Estensione firmata: ${player.name} resta a ${formatMoney(result.salary)}/anno indicizzato dal ${result.extensionStartSeason} per ${result.years} ${result.years === 1 ? 'stagione' : 'stagioni'}.`
      : `${player.name} ha rifiutato l'estensione (richiesta circa ${formatMoney(result.demand)}/anno). Morale in calo: riprova tra tre giorni.`);
  });
  return wrap;
}
