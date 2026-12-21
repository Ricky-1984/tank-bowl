// Confronto giocatori in modale: due schede affiancate con selettori
// per cambiare giocatore, valori migliori evidenziati. Usato da
// scheda giocatore, Rosa, scambi (soprattutto) e rinnovi.
import { el, teamBadge } from './team-badge.js';
import { playerAvatar, playerNumber } from './player-avatar.js';
import { ensureTeamIdentity, identityFor, isCaptain } from '../../engine/team-identity.js';
import { helmetSvg, kitSvg } from './team-kit.js';

// Mini divisa nel confronto: kit casa con numero/cognome e casco,
// piccoli e senza testi sopra, così a 360px le due schede restano
// leggibili. Solo presentazione, chiamate difensive.
function compareKitArt(info, season) {
  if (!info.team) return null;
  try { ensureTeamIdentity(info.team); } catch { /* identità opzionale */ }
  const safe = (build) => { try { return build() || ''; } catch { return ''; } };
  const captain = safe(() => isCaptain(info.team, info.player)) === true;
  const championPatch = season != null
    && Number(safe(() => identityFor(info.team))?.championPatchSeason) === Number(season);
  const surname = info.player.name.split(' ').slice(-1)[0].toUpperCase();
  const wrap = el('span', 'compare-kit');
  wrap.setAttribute('aria-hidden', 'true');
  wrap.style.cssText = 'display:inline-flex;align-items:center;gap:.25rem;flex:0 0 auto;max-width:100%;pointer-events:none';
  for (const [svg, size] of [
    [safe(() => kitSvg(info.team, 'home', {
      number: playerNumber(info.player), name: surname, captain,
      championPatch: championPatch ? season : false, view: 'front',
    })), 42],
    [safe(() => helmetSvg(info.team, 'home')), 36],
  ]) {
    if (!svg) continue;
    const box = el('span', 'compare-kit-art');
    box.style.cssText = `display:inline-flex;width:${size}px;height:${size}px;max-width:100%`;
    box.innerHTML = svg;
    const node = box.querySelector('svg');
    if (node) node.style.cssText = 'width:100%;height:100%;display:block';
    wrap.append(box);
  }
  return wrap.children.length ? wrap : null;
}
import {
  comparablePlayers, comparePlayers, defaultComparePartner,
} from '../../engine/player-compare.js';

function playerSelect(state, label, selectedId, onChange) {
  const wrap = el('label', 'compare-select');
  wrap.append(el('span', null, label));
  const select = el('select');
  select.setAttribute('aria-label', label);
  const entries = comparablePlayers(state)
    .sort((a, b) => a.player.role.localeCompare(b.player.role)
      || b.player.overall - a.player.overall
      || a.player.name.localeCompare(b.player.name));
  let currentRole = null;
  let group = null;
  for (const entry of entries) {
    if (entry.player.role !== currentRole) {
      currentRole = entry.player.role;
      group = document.createElement('optgroup');
      group.label = currentRole;
      select.append(group);
    }
    const option = document.createElement('option');
    option.value = entry.player.id;
    option.textContent = `${entry.player.name} · ${entry.player.overall} · ${entry.player.age} anni · ${entry.teamLabel}`;
    option.selected = entry.player.id === selectedId;
    group.append(option);
  }
  select.addEventListener('change', () => onChange(select.value));
  wrap.append(select);
  return wrap;
}

function headerCard(info, season = null) {
  const card = el('div', 'compare-head');
  card.style.flexWrap = 'wrap';
  if (info.team) card.append(playerAvatar(info.player, info.team, { decorative: true }));
  const kit = compareKitArt(info, season);
  if (kit) card.append(kit);
  const title = el('div', 'compare-head-text');
  const link = el('a', null, info.player.name);
  link.href = `#/giocatore/${encodeURIComponent(info.player.id)}`;
  const heading = el('h4');
  heading.append(link);
  title.append(heading,
    el('p', 'muted', `${info.player.role} · ${info.player.overall} overall · ${info.player.age} anni`));
  if (info.team) title.append(teamBadge(info.team));
  else title.append(el('p', 'muted', info.teamLabel));
  card.append(title);
  return card;
}

export function openPlayerCompare(ctx, { leftId, rightId = null } = {}) {
  const state = ctx.state;
  let left = leftId;
  let right = rightId && rightId !== leftId
    ? rightId
    : defaultComparePartner(state, leftId);
  if (!left || !right) return false;

  const dialog = el('dialog', 'management-dialog compare-dialog');
  dialog.setAttribute('aria-labelledby', 'compare-title');
  const header = el('div', 'management-dialog-header');
  const title = el('h3', null, 'Confronto giocatori');
  title.id = 'compare-title';
  const close = el('button', 'button', 'Chiudi');
  close.type = 'button';
  close.addEventListener('click', () => dialog.close());
  header.append(title, close);
  const body = el('div', 'management-dialog-body compare-body');
  dialog.append(header, body);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  function render() {
    const comparison = comparePlayers(state, left, right);
    body.replaceChildren();
    if (!comparison) {
      body.append(el('p', 'muted', 'Uno dei due giocatori non è più disponibile.'));
      return;
    }
    const pickers = el('div', 'compare-pickers');
    pickers.append(
      playerSelect(state, 'Primo giocatore', left, (id) => { left = id; render(); }),
      playerSelect(state, 'Secondo giocatore', right, (id) => { right = id; render(); }),
    );
    const swap = el('button', 'button', '⇄ Scambia lati');
    swap.type = 'button';
    swap.addEventListener('click', () => { [left, right] = [right, left]; render(); });
    pickers.append(swap);
    body.append(pickers);

    const heads = el('div', 'compare-heads');
    heads.append(
      headerCard(comparison.left, state.season),
      el('div', 'compare-vs', 'VS'),
      headerCard(comparison.right, state.season),
    );
    body.append(heads);

    const { score } = comparison;
    const verdict = score.left === score.right
      ? `Pari nelle voci confrontate (${score.left}–${score.right}): decidono ruolo, età e contratto.`
      : `${score.left > score.right ? comparison.left.player.name : comparison.right.player.name} avanti in ${Math.max(score.left, score.right)} voci contro ${Math.min(score.left, score.right)} (età, stipendio e disponibilità contano al contrario: meno è meglio).`;
    body.append(el('p', 'compare-verdict', verdict));

    const table = el('table', 'compare-table');
    const caption = el('caption', 'sr-only',
      `Confronto tra ${comparison.left.player.name} e ${comparison.right.player.name}: il valore migliore di ogni riga è evidenziato.`);
    table.append(caption);
    const thead = el('thead');
    const headRow = el('tr');
    for (const text of [comparison.left.player.name, 'Voce', comparison.right.player.name]) {
      headRow.append(el('th', null, text));
    }
    thead.append(headRow);
    const tbody = el('tbody');
    for (const row of comparison.rows) {
      const tr = el('tr');
      const leftCell = el('td', row.winner === 'left' ? 'compare-better' : null, row.left.label);
      const rightCell = el('td', row.winner === 'right' ? 'compare-better' : null, row.right.label);
      if (row.winner === 'left') leftCell.setAttribute('aria-label', `${row.left.label}, migliore in ${row.label}`);
      if (row.winner === 'right') rightCell.setAttribute('aria-label', `${row.right.label}, migliore in ${row.label}`);
      tr.append(leftCell, el('th', 'compare-row-label', row.label), rightCell);
      tbody.append(tr);
    }
    table.append(thead, tbody);
    const scroll = el('div', 'compare-scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('aria-label', 'Tabella di confronto scorrevole');
    scroll.append(table);
    body.append(scroll);
  }
  render();
  dialog.showModal();
  return true;
}

// Pulsante pronto da inserire nelle pagine.
export function compareButton(ctx, leftId, rightId = null, label = 'Confronta') {
  const button = el('button', 'button compare-open', label);
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  button.addEventListener('click', () => openPlayerCompare(ctx, { leftId, rightId }));
  return button;
}
