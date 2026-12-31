// Pagina Stadio (fase 5): panoramica con pianta dall'alto, editor
// a settori con bozza locale e stima gratuita, servizi/strutture
// nella stessa bozza, nome e naming rights. Azioni in alto, tab e
// card affiancate: poco scrolling, target >= 44px.
import { el } from '../components/team-badge.js';
import { currentLocale } from '../../utils/language.js';
import { renderTabs } from '../components/tabs.js';
import { showConfirmDialog } from '../components/message-dialog.js';
import { createStadium3dView } from '../components/stadium-3d.js';
import { monogramSvg } from '../components/team-kit.js';
import { mascotSvg } from '../components/team-mascot.js';
import { MASCOT_ARCHETYPE_LABELS, mascotFor } from '../../engine/team-identity.js';
import { deriveStadiumVisualModel } from '../../engine/stadium-visual.js';
import { userTeam } from '../../state/game-state.js';
import { formatMoney } from '../../engine/finances.js';
import {
  APPEARANCE_OPTIONS, BLIMP, FACILITIES, SECTORS, SECTOR_TYPES, SERVICES,
  chooseNaming, constructionCreditLimit, ensureStadium, estimateProject,
  facilityFactors, namingExitPenalty, namingOffers, resetStadiumAppearance,
  sectorCapacity, setStadiumAppearance, setStadiumName, stadiumEffects,
  startStadiumProject,
} from '../../engine/stadium.js';

// Preferenza di presentazione per la sessione: sopravvive ai
// ridisegni della pagina, non entra nel salvataggio carriera.
let overviewViewMode = '3d';
let editorViewMode = 'plan';

const SVG_NS = 'http://www.w3.org/2000/svg';
// Pianta dall'alto: anello di 8 settori attorno al campo.
const SECTOR_SHAPES = {
  nord: { points: '105,25 295,25 295,80 105,80', x: 200, y: 56 },
  sud: { points: '105,220 295,220 295,275 105,275', x: 200, y: 251 },
  est: { points: '295,80 370,80 370,220 295,220', x: 332, y: 150 },
  ovest: { points: '30,80 105,80 105,220 30,220', x: 67, y: 150 },
  'nord-est': { points: '295,25 370,25 370,80 295,80', x: 332, y: 56 },
  'nord-ovest': { points: '30,25 105,25 105,80 30,80', x: 67, y: 56 },
  'sud-est': { points: '295,220 370,220 370,275 295,275', x: 332, y: 251 },
  'sud-ovest': { points: '30,220 105,220 105,275 30,275', x: 67, y: 251 },
};
const TYPE_FILL_OPACITY = { none: 0.06, open: 0.38, covered: 0.68, double: 1, triple: 1 };

const clone = (value) => JSON.parse(JSON.stringify(value));
const fmt = (value) => Math.round(value).toLocaleString(currentLocale());
const typeLabel = (type) => SECTOR_TYPES.find((item) => item.id === type)?.label ?? type;
const serviceLabel = (id) => SERVICES.find((item) => item.id === id)?.label ?? id;

function metric(label, value) {
  const row = el('div', 'management-metric');
  row.append(el('span', null, label), el('strong', null, String(value)));
  return row;
}

function svgNode(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

// Pianta SVG: campo al centro, settori colorati per tipo con i
// colori squadra. Interattiva nell'editor (role=button, tastiera),
// descrittiva in panoramica.
function stadiumPlan(team, sectors, { interactive = false, onSector = null } = {}) {
  const svg = svgNode('svg', {
    viewBox: '0 0 400 300', class: 'stadium-plan',
    role: interactive ? 'group' : 'img',
    'aria-label': interactive
      ? 'Pianta dello stadio: scegli un settore per modificarlo'
      : 'Pianta dello stadio dall’alto, campo al centro e otto settori attorno',
  });
  for (const sector of SECTORS) {
    const shape = SECTOR_SHAPES[sector.id];
    const current = sectors[sector.id] ?? { type: 'none', services: [] };
    const capacity = sectorCapacity(sector.id, current.type);
    const group = svgNode('g', { class: `stadium-sector is-${current.type}` });
    group.append(svgNode('polygon', {
      points: shape.points,
      fill: current.type === 'none' ? 'var(--muted)' : team.color,
      'fill-opacity': TYPE_FILL_OPACITY[current.type],
      stroke: current.type === 'double' || current.type === 'triple'
        ? team.accent : 'var(--border)',
      'stroke-width': current.type === 'triple' ? 5
        : current.type === 'double' ? 3 : 1.5,
      'stroke-dasharray': current.type === 'none' ? '5 4' : 'none',
    }));
    // Angoli abbreviati (NO/NE/SO/SE): il nome intero usciva dal
    // riquadro. Il nome completo resta in aria-label e nella modale.
    group.append(svgNode('text', {
      x: shape.x, y: shape.y - 4, class: 'stadium-sector-name',
      'text-anchor': 'middle', 'aria-hidden': 'true',
    }, sector.shortLabel ?? sector.label));
    group.append(svgNode('text', {
      x: shape.x, y: shape.y + 13, class: 'stadium-sector-capacity',
      'text-anchor': 'middle', 'aria-hidden': 'true',
    }, capacity ? fmt(capacity) : '—'));
    if (interactive) {
      group.setAttribute('role', 'button');
      group.setAttribute('tabindex', '0');
      group.dataset.sector = sector.id;
      group.setAttribute('aria-haspopup', 'dialog');
      group.setAttribute('aria-label',
        `Settore ${sector.label}: ${typeLabel(current.type).toLowerCase()}` +
        `${capacity ? `, ${fmt(capacity)} posti` : ''}` +
        `${current.services.length ? `, servizi: ${current.services.map(serviceLabel).join(', ')}` : ''}. Modifica`);
      group.addEventListener('click', () => onSector?.(sector.id, group));
      group.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onSector?.(sector.id, group);
      });
    }
    svg.append(group);
  }
  // Campo: rettangolo verde, linee delle yard e centro.
  const field = svgNode('g', { class: 'stadium-field', 'aria-hidden': 'true' });
  field.append(svgNode('rect', { x: 105, y: 80, width: 190, height: 140, fill: '#2e7d32' }));
  for (let i = 1; i < 10; i++) {
    field.append(svgNode('line', {
      x1: 105 + i * 19, y1: 80, x2: 105 + i * 19, y2: 220,
      stroke: 'rgb(255 255 255 / .55)', 'stroke-width': i === 5 ? 2.5 : 1.2,
    }));
  }
  field.append(svgNode('rect', {
    x: 105, y: 80, width: 190, height: 140, fill: 'none',
    stroke: 'rgb(255 255 255 / .8)', 'stroke-width': 2,
  }));
  svg.append(field);
  return svg;
}

function legend() {
  const wrap = el('ul', 'stadium-legend');
  wrap.setAttribute('aria-label', 'Legenda tipi di tribuna');
  for (const type of SECTOR_TYPES) {
    const item = el('li');
    const swatch = el('span', `stadium-swatch is-${type.id}`);
    swatch.setAttribute('aria-hidden', 'true');
    item.append(swatch, el('span', null, type.label));
    wrap.append(item);
  }
  return wrap;
}


// Commutatore 3D/Pianta condiviso da Panoramica, Editor e card
// stadio avversaria: stessa presentazione ovunque.
function stadiumViewToggle(label, modes, current, onChange) {
  const group = el('div', 'chip-group stadium-view-toggle');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  const buttons = modes.map(([mode, text]) => {
    const button = el('button', 'chip market-chip', text);
    button.type = 'button';
    button.dataset.viewMode = mode;
    button.setAttribute('aria-pressed', String(mode === current));
    button.addEventListener('click', () => {
      for (const item of buttons) {
        item.setAttribute('aria-pressed', String(item.dataset.viewMode === mode));
      }
      onChange(mode);
    });
    group.append(button);
    return button;
  });
  return group;
}

// Card stadio avversaria in sola lettura, per la pagina di una
// squadra CPU: stessi dati reali e stessa vista 3D/Pianta della
// Panoramica, niente editor, servizi o naming. La vista 3D si
// crea al primo tocco, così aprire una rosa avversaria non carica
// Three.js finché non serve.
export function opponentStadiumCard(state, team) {
  const stadium = ensureStadium(state, team);
  const effects = stadiumEffects(state, team);
  const card = el('section', 'card stadium-view-card opponent-stadium-card');
  card.dataset.opponentStadium = team.id;
  const header = el('div', 'stadium-view-header');
  header.append(el('h3', null, stadium.name));
  const toggleHost = el('div');
  header.append(toggleHost);
  card.append(header);
  card.append(el('p', 'muted',
    'Stadio avversario in sola lettura: vista 3D e pianta dai dati reali della squadra, senza modifiche.'));
  const metrics = el('div', 'management-metrics opponent-metrics');
  metrics.append(
    metric('Capienza', fmt(effects.capacity)),
    metric('Atmosfera', `${effects.atmosphere}/100`),
    metric('Vantaggio casa', `+${effects.homeAdvantage.toLocaleString(currentLocale())}`),
    metric('Forma', effects.roof
      ? `Catino con tetto ${stadium.appearance.roofShape === 'curved' ? 'curvo' : 'rettangolare'}`
      : effects.closedBowl ? 'Catino chiuso' : 'Aperto'),
  );
  if (effects.vipCount) {
    metrics.append(metric('Box VIP', `${effects.vipCount} settori`));
  }
  if (effects.blimp) {
    metrics.append(metric('Dirigibile sponsor', 'Attivo'));
  }
  card.append(metrics);
  if (stadium.project) {
    card.append(el('p', 'stadium-project-note',
      `Cantiere in corso: ${stadium.project.label}, ${stadium.project.weeksLeft} settimane rimaste, capienza ridotta del 15%.`));
  }
  const viewHost = el('div', 'stadium-view-host opponent-stadium-host');
  viewHost.hidden = true;
  const description = el('p', 'visually-hidden stadium-3d-description');
  description.hidden = true;
  const actions = el('div', 'action-row');
  const openButton = el('button', 'button primary', 'Vedi stadio 3D');
  openButton.type = 'button';
  openButton.setAttribute('aria-expanded', 'false');
  actions.append(openButton);
  card.append(actions, viewHost, description);
  let view3d = null;
  let legendEl = null;
  let mode = '3d';
  const showMode = (next) => {
    mode = next;
    if (!view3d) {
      view3d = createStadium3dView({
        fallback: () => stadiumPlan(team, stadium.sectors),
      });
      description.textContent = view3d.update({
        team, stadium, project: stadium.project, state,
      }).description;
    }
    viewHost.replaceChildren(mode === '3d'
      ? view3d.element
      : stadiumPlan(team, stadium.sectors));
    description.hidden = mode !== '3d';
  };
  openButton.addEventListener('click', () => {
    const opening = viewHost.hidden;
    viewHost.hidden = !opening;
    openButton.textContent = opening ? 'Nascondi stadio' : 'Vedi stadio 3D';
    openButton.setAttribute('aria-expanded', String(opening));
    if (legendEl) legendEl.hidden = !opening;
    if (opening) {
      if (!toggleHost.childElementCount) {
        toggleHost.append(stadiumViewToggle('Vista stadio',
          [['3d', '3D'], ['plan', 'Pianta']], mode, showMode));
        legendEl = legend();
        legendEl.hidden = false;
        card.append(legendEl);
      }
      showMode(mode);
    } else {
      description.hidden = true;
    }
  });
  return card;
}

// Incasso stimato a partita in casa per una configurazione data:
// biglietti + bar/ristoranti + merch, pubblico ~82% della capienza
// corretta per la domanda. Solo stima per confrontare le bozze.
function estimatedMatchIncome(state, team, sectors, facilities, extras) {
  const fakeTeam = {
    ...team,
    stadium: {
      ...clone(team.stadium), sectors: clone(sectors), facilities: clone(facilities),
      extras: clone(extras ?? team.stadium.extras), project: null,
    },
  };
  const effects = stadiumEffects(state, fakeTeam);
  const ticketPrice = team.finance?.ticketPrice ?? 55;
  const attendance = Math.min(
    effects.capacity,
    Math.round(effects.capacity * 0.82 * effects.demandFactor),
  );
  const income = attendance * (ticketPrice + 7.5 * effects.foodMultiplier + 8.8 * effects.merchMultiplier) / 1e6;
  return { attendance, income, effects };
}

export function renderStadium(root, ctx) {
  const state = ctx.state;
  const team = userTeam(state);
  const stadium = ensureStadium(state, team);
  const effects = stadiumEffects(state, team);
  // Bozza locale condivisa da Editor e Servizi/strutture: si paga
  // solo confermando i lavori, la stima è gratis.
  const draft = {
    sectors: clone(stadium.sectors),
    facilities: clone(stadium.facilities),
    extras: clone(stadium.extras),
  };

  root.append(el('h2', null, 'Stadio'));
  const status = el('p', 'management-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.textContent = stadium.project
    ? `${stadium.name}: cantiere in corso (${stadium.project.label}), ${stadium.project.weeksLeft} settimane rimaste, capienza ridotta a ${fmt(effects.capacity)}.`
    : `${stadium.name}: ${fmt(effects.capacity)} posti, atmosfera ${effects.atmosphere}/100, vantaggio casa +${effects.homeAdvantage.toLocaleString(currentLocale())}.`;
  root.append(status);

  const refresh = (message) => {
    ctx.save();
    ctx.refresh?.();
    if (message) {
      const next = document.querySelector('.management-status');
      if (next) next.textContent = message;
    }
  };

  // --- Viste 3D: Panoramica, anteprima bozza Editor, Aspetto ---
  const overview3d = createStadium3dView({
    fallback: () => stadiumPlan(team, stadium.sectors),
  });
  const editor3d = createStadium3dView({
    fallback: () => stadiumPlan(team, draft.sectors),
  });
  const appearance3d = createStadium3dView({
    className: 'is-large',
    fallback: () => stadiumPlan(team, stadium.sectors),
  });
  const overviewDescription = el('p', 'visually-hidden stadium-3d-description');
  const editorDescription = el('p', 'visually-hidden stadium-3d-description');
  const appearanceDescription = el('p', 'visually-hidden stadium-3d-description');
  function updateCurrent3dViews() {
    const args = { team, stadium, project: stadium.project, state };
    overviewDescription.textContent = overview3d.update(args).description;
    appearanceDescription.textContent = appearance3d.update(args).description;
  }
  function updateEditor3dView() {
    editorDescription.textContent = editor3d.update({
      team, stadium, sectors: draft.sectors, facilities: draft.facilities,
      extras: draft.extras, draft: true, state,
    }).description;
  }
  updateCurrent3dViews();

  // --- Riepilogo bozza condiviso (Editor + Servizi) ---
  const summaryHosts = [];
  const confirmButtons = [];
  function renderSummary(host) {
    const estimate = estimateProject(stadium, draft.sectors, draft.facilities, draft.extras);
    const draftIncome = estimatedMatchIncome(state, team, draft.sectors, draft.facilities, draft.extras);
    const currentIncome = estimatedMatchIncome(state, team, stadium.sectors, stadium.facilities, stadium.extras);
    host.replaceChildren();
    const metrics = el('div', 'management-metrics opponent-metrics');
    metrics.append(
      metric('Capienza bozza', fmt(estimate.capacity)),
      metric('Variazione posti', `${estimate.capacityDelta >= 0 ? '+' : '−'}${fmt(Math.abs(estimate.capacityDelta))}`),
      metric('Costo lavori', estimate.changed ? formatMoney(estimate.cost) : '—'),
      metric('Durata', estimate.weeks ? `${estimate.weeks} settimane` : '—'),
      metric('Rata settimanale', estimate.weeklyCost ? formatMoney(estimate.weeklyCost) : '—'),
      metric('Incasso stimato/casa', formatMoney(draftIncome.income)),
    );
    host.append(metrics);
    const delta = draftIncome.income - currentIncome.income;
    const creditLimit = constructionCreditLimit(state, team);
    host.append(el('p', 'muted',
      `Credito cantieri dichiarato: limite ${formatMoney(creditLimit)} (cassa ${formatMoney(team.finance?.cash ?? 0)} − costo non può scendere sotto −limite; cresce con naming/sponsor/dirigibile).`));
    host.append(el('p', 'muted',
      `Stima gratuita: circa ${fmt(draftIncome.attendance)} spettatori a partita in casa, ` +
      `incasso ${delta >= 0 ? '+' : '−'}${formatMoney(Math.abs(delta))} rispetto a oggi. ` +
      'I lavori si pagano a rate settimanali dalle finanze; durante il cantiere la capienza cala del 15%.'));
    if (draft.extras.blimp) {
      host.append(el('p', 'muted',
        `Dirigibile sponsor nella bozza: ${formatMoney(BLIMP.cost)} di acquisto nel cantiere, ` +
        `poi sponsor dedicato da ${formatMoney(BLIMP.annualSponsor)}/anno e manutenzione ` +
        `${BLIMP.weeklyMaintenance.toLocaleString(currentLocale(), { minimumFractionDigits: 3 })} M€/settimana.`));
    }
    if (estimate.errors.length) {
      const errors = el('ul', 'stadium-errors');
      errors.setAttribute('role', 'alert');
      for (const error of estimate.errors) errors.append(el('li', null, error));
      host.append(errors);
    }
    const canConfirm = estimate.valid && estimate.changed && !stadium.project;
    for (const button of confirmButtons) button.disabled = !canConfirm;
    return estimate;
  }
  function updateDraftUI() {
    for (const host of summaryHosts) renderSummary(host);
    renderEditorBody();
    renderFacilities();
    updateEditor3dView();
  }

  async function confirmWorks(event) {
    if (!await showConfirmDialog({
      title: 'Confermare i lavori?',
      message: 'Il cantiere non è annullabile e le rate partono dalla prossima chiusura settimanale.',
      confirmLabel: 'Conferma lavori',
      danger: true,
      opener: event?.currentTarget,
    })) return;
    const result = startStadiumProject(state, team, draft);
    if (!result.ok) {
      status.textContent = result.error;
      return;
    }
    refresh(result.applied
      ? `Modifiche applicate subito${result.refund ? `: rimborso demolizione ${formatMoney(result.refund)} accreditato` : ': nessun costo da pagare'}.`
      : `Lavori avviati: ${result.weeks} settimane, rata ${formatMoney(result.project.weeklyCost)} a settimana.`);
  }
  function cancelDraft() {
    draft.sectors = clone(stadium.sectors);
    draft.facilities = clone(stadium.facilities);
    draft.extras = clone(stadium.extras);
    updateDraftUI();
    status.textContent = 'Bozza annullata: lo stadio resta com’è.';
  }
  // Azioni in alto, uguali in Editor e Servizi (stessa bozza).
  function draftActions() {
    const wrap = el('div', 'stadium-actions');
    const confirm = el('button', 'button primary', stadium.project ? 'Cantiere in corso' : 'Conferma lavori');
    confirm.type = 'button';
    confirm.addEventListener('click', confirmWorks);
    confirmButtons.push(confirm);
    const cancel = el('button', 'button', 'Annulla modifiche');
    cancel.type = 'button';
    cancel.addEventListener('click', cancelDraft);
    wrap.append(confirm, cancel);
    if (stadium.project) {
      wrap.append(el('p', 'muted stadium-actions-note',
        'Un cantiere alla volta: puoi preparare e stimare la bozza, la conferma si sblocca a lavori finiti.'));
    }
    return wrap;
  }
  function summaryCard() {
    const card = el('section', 'card stadium-summary');
    card.append(el('h4', null, 'Riepilogo'));
    const host = el('div');
    summaryHosts.push(host);
    card.append(host);
    return card;
  }

  // --- Modale settore ---
  const dialog = el('dialog', 'management-dialog stadium-dialog');
  dialog.setAttribute('aria-labelledby', 'stadium-dialog-title');
  const dialogHeader = el('div', 'management-dialog-header');
  const dialogTitle = el('h3', null, 'Settore');
  dialogTitle.id = 'stadium-dialog-title';
  const dialogClose = el('button', 'button', 'Chiudi');
  dialogClose.type = 'button';
  dialogHeader.append(dialogTitle, dialogClose);
  const dialogBody = el('div', 'management-dialog-body');
  dialog.append(dialogHeader, dialogBody);
  let dialogOpener = null;
  dialogClose.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
  });
  dialog.addEventListener('close', () => dialogOpener?.focus?.());

  function openSectorDialog(sectorId, opener) {
    const sector = SECTORS.find((item) => item.id === sectorId);
    const current = draft.sectors[sectorId];
    let chosenType = current.type;
    const chosenServices = new Set(current.services);
    dialogOpener = opener;
    dialogTitle.textContent = `Settore ${sector.label}`;
    dialogBody.replaceChildren();
    dialogBody.append(el('p', 'muted',
      sector.kind === 'corner'
        ? `Angolo: costruibile solo se le tribune ${sector.adjacent.map((id) => SECTORS.find((s) => s.id === id).label).join(' e ')} esistono.`
        : 'Tribuna laterale: regge gli angoli adiacenti.'));

    const typeGroup = el('fieldset', 'stadium-fieldset');
    typeGroup.append(el('legend', null, 'Tipo di tribuna'));
    const serviceInputs = [];
    const capacityNote = el('p', 'stadium-dialog-capacity');
    const vipNote = el('p', 'muted stadium-vip-note');
    const syncDialog = () => {
      capacityNote.textContent = `Posti in questo settore: ${fmt(sectorCapacity(sectorId, chosenType))}`;
      const vipAllowed = chosenType === 'double' || chosenType === 'triple';
      for (const input of serviceInputs) {
        input.disabled = chosenType === 'none'
          || (input.dataset.service === 'vip' && !vipAllowed);
        // Downgrade sotto il doppio anello: il box VIP si perde.
        if (input.dataset.service === 'vip' && !vipAllowed && input.checked) {
          input.checked = false;
          chosenServices.delete('vip');
        }
      }
      vipNote.textContent = vipAllowed
        ? 'Box VIP (4,5 M€): fascia hospitality vetrata, più atmosfera, domanda e incassi catering.'
        : 'Box VIP (4,5 M€): costruibile solo con doppio o triplo anello.';
    };
    for (const type of SECTOR_TYPES) {
      const label = el('label', 'stadium-option');
      const input = el('input');
      input.type = 'radio';
      input.name = 'stadium-sector-type';
      input.value = type.id;
      input.checked = type.id === chosenType;
      input.addEventListener('change', () => { chosenType = type.id; syncDialog(); });
      label.append(input, el('span', null,
        `${type.label} · ${fmt(sectorCapacity(sectorId, type.id))} posti`));
      typeGroup.append(label);
    }
    dialogBody.append(typeGroup);

    const serviceGroup = el('fieldset', 'stadium-fieldset');
    serviceGroup.append(el('legend', null, 'Servizi in questo settore'));
    for (const service of SERVICES) {
      const label = el('label', 'stadium-option');
      const input = el('input');
      input.type = 'checkbox';
      input.dataset.service = service.id;
      input.checked = chosenServices.has(service.id);
      input.addEventListener('change', () => {
        if (input.checked) chosenServices.add(service.id);
        else chosenServices.delete(service.id);
      });
      serviceInputs.push(input);
      label.append(input, el('span', null, service.label));
      serviceGroup.append(label);
    }
    dialogBody.append(serviceGroup, vipNote, capacityNote);

    const actions = el('div', 'stadium-actions');
    const apply = el('button', 'button primary', 'Applica alla bozza');
    apply.type = 'button';
    apply.addEventListener('click', () => {
      draft.sectors[sectorId] = {
        type: chosenType,
        services: chosenType === 'none' ? [] : [...chosenServices].filter((id) =>
          id !== 'vip' || chosenType === 'double' || chosenType === 'triple'),
      };
      dialog.close();
      updateDraftUI();
      // Il focus torna sul settore appena modificato nella pianta.
      document.querySelector(`.stadium-sector[data-sector="${sectorId}"]`)?.focus?.();
      status.textContent = `Bozza aggiornata: settore ${sector.label} ${typeLabel(chosenType).toLowerCase()}. Conferma i lavori per avviare il cantiere.`;
    });
    actions.append(apply);
    dialogBody.append(actions);
    syncDialog();
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    dialogBody.querySelector('input:checked')?.focus?.();
  }

  // --- Bacheca: titoli, finali e numeri ritirati dalla history ---
  // Card esistente, una voce per riga (compact-list), monogramma
  // identità a fianco del titolo. Vuoto dichiarato se non c'è nulla.
  function trophyCaseCard() {
    const model = deriveStadiumVisualModel({ team, stadium, state });
    const { titles, finals, retiredNumbers, empty } = model.trophyCase;
    const card = el('section', 'card stadium-trophy-case');
    card.dataset.trophyCase = 'true';
    const heading = el('div', 'stadium-view-header');
    const titleWrap = el('div');
    titleWrap.style.cssText = 'min-width:0;overflow-wrap:anywhere';
    titleWrap.append(
      el('h4', null, 'Bacheca'),
      el('p', 'muted', `${model.monogram} · ${model.wordmark}`),
    );
    heading.append(titleWrap);
    try {
      const art = el('span', 'stadium-trophy-monogram');
      art.setAttribute('aria-hidden', 'true');
      art.style.cssText = 'display:inline-flex;width:48px;height:48px;flex:0 0 auto';
      art.innerHTML = monogramSvg(team);
      const svg = art.querySelector('svg');
      if (svg) svg.style.cssText = 'width:100%;height:100%;display:block';
      heading.append(art);
    } catch { /* monogramma testuale già nel sottotitolo */ }
    card.append(heading);
    const metrics = el('div', 'management-metrics opponent-metrics');
    metrics.append(
      metric('Titoli', titles.length),
      metric('Finali giocate', finals.length),
      metric('Numeri ritirati', retiredNumbers.length),
      metric('Monogramma', model.monogram),
    );
    card.append(metrics);
    if (empty) {
      card.append(el('p', 'muted stadium-trophy-empty',
        'Bacheca vuota: nessun titolo, finale o numero ritirato finora. '
        + `Il monogramma ${model.monogram} è già su LED ribbon, end zone e pubblico in 3D: `
        + 'il primo trofeo appenderà qui e in tribuna il suo banner.'));
      return card;
    }
    const list = el('ul', 'compact-list stadium-trophy-list');
    list.setAttribute('aria-label', 'Titoli, finali e numeri ritirati');
    for (const title of titles) {
      list.append(el('li', null,
        `🏆 Campioni ${title.season}`
        + `${title.opponentName ? ` · finale contro ${title.opponentName}` : ''}`
        + `${title.score ? ` ${title.score}` : ''}`));
    }
    for (const final of finals) {
      list.append(el('li', null,
        `${final.won ? '🏆' : '🥈'} Finale ${final.season}: ${final.won ? 'vinta' : 'persa'}`
        + `${final.opponentName ? ` contro ${final.opponentName}` : ''}`
        + `${final.score ? ` ${final.score}` : ''}`));
    }
    for (const retired of retiredNumbers) {
      list.append(el('li', null,
        `👕 #${retired.number}${retired.playerName ? ` ${retired.playerName}` : ''}`
        + `${retired.season ? ` · numero ritirato nel ${retired.season}` : ' · numero ritirato'}`));
    }
    card.append(list);
    card.append(el('p', 'muted',
      'In 3D i banner dei titoli e le maglie ritirate sono appesi sotto il bordo della tribuna; '
      + 'il pubblico indossa maglie casa e alternativa.'));
    return card;
  }

  // --- Panoramica ---
  function overviewPanel() {
    const wrap = el('div', 'management-panel');
    const grid = el('div', 'management-grid stadium-overview-grid');
    const planCard = el('section', 'card stadium-view-card');
    const planHeader = el('div', 'stadium-view-header');
    planHeader.append(el('h4', null, stadium.name));
    const viewHost = el('div', 'stadium-view-host');
    const showOverviewMode = (mode) => {
      overviewViewMode = mode;
      viewHost.replaceChildren(mode === '3d'
        ? overview3d.element
        : stadiumPlan(team, stadium.sectors));
      overviewDescription.hidden = mode !== '3d';
    };
    planHeader.append(stadiumViewToggle('Vista stadio', [['3d', '3D'], ['plan', 'Pianta']],
      overviewViewMode, showOverviewMode));
    planCard.append(planHeader, viewHost, overviewDescription, legend());
    showOverviewMode(overviewViewMode);
    grid.append(planCard);

    const effectsCard = el('section', 'card');
    effectsCard.append(el('h4', null, 'Effetti'));
    const metrics = el('div', 'management-metrics opponent-metrics');
    metrics.append(
      metric('Capienza', fmt(effects.capacity)),
      metric('Atmosfera', `${effects.atmosphere}/100`),
      metric('Vantaggio casa', `+${effects.homeAdvantage.toLocaleString(currentLocale())}`),
      metric('Domanda biglietti', `×${effects.demandFactor.toLocaleString(currentLocale())}`),
      metric('Bar e ristoranti', `×${effects.foodMultiplier.toLocaleString(currentLocale())}`),
      metric('Merchandising', `×${effects.merchMultiplier.toLocaleString(currentLocale())}`),
      metric('Servizi totali', effects.servicesCount),
      metric('Manutenzione/sett.', formatMoney(effects.weeklyMaintenance)),
      metric('Naming/sett.', effects.namingWeekly ? formatMoney(effects.namingWeekly) : '—'),
      metric('Forma', effects.roof
        ? `Catino con tetto ${stadium.appearance.roofShape === 'curved' ? 'curvo' : 'rettangolare'}`
        : effects.closedBowl ? 'Catino chiuso' : 'Aperto'),
      metric('Box VIP', effects.vipCount ? `${effects.vipCount} settori` : '—'),
      metric('Dirigibile sponsor', effects.blimp
        ? `Attivo · +${formatMoney(effects.blimpAnnual)}/anno` : '—'),
    );
    effectsCard.append(metrics);
    effectsCard.append(el('p', 'muted',
      'Catino chiuso e tribune alte spingono atmosfera e vantaggio casa; ' +
      'servizi e comfort alzano incassi e domanda; il terzo anello porta a 124.000 posti ' +
      'e i box VIP (solo doppio/triplo anello) spingono atmosfera e catering. ' +
      'Il dirigibile sponsor si compra in Servizi: vola sopra lo stadio in 3D e porta uno sponsor dedicato. ' +
      'Due sole tribune altissime ' +
      'fanno scena, ma il rumore si disperde: atmosfera più bassa del catino.'));
    if (stadium.project) {
      const done = stadium.project.totalWeeks - stadium.project.weeksLeft;
      effectsCard.append(el('p', 'stadium-project-note',
        `Cantiere: ${stadium.project.label} · settimana ${done + 1} di ${stadium.project.totalWeeks} · ` +
        `rata ${formatMoney(stadium.project.weeklyCost)}/settimana · capienza ridotta del 15% fino a fine lavori.`));
    }
    grid.append(effectsCard);
    grid.append(trophyCaseCard());
    // Card mascotte in Panoramica: stessa identità dell'editor
    // Divise, fuori dallo stadio 3D sul piazzale d'ingresso.
    try {
      const mascot = mascotFor(team);
      const mascotCard = el('section', 'card stadium-mascot-card');
      mascotCard.dataset.mascotCard = 'true';
      mascotCard.append(el('h4', null, `Mascotte: ${mascot.name}`));
      const art = el('div', 'stadium-mascot-art');
      art.style.cssText = 'display:flex;justify-content:center;max-width:100%';
      art.innerHTML = mascotSvg(team);
      const svg = art.querySelector('svg');
      if (svg) svg.style.cssText = 'width:min(180px,60vw);height:auto;display:block';
      mascotCard.append(art);
      mascotCard.append(el('p', 'muted',
        `${MASCOT_ARCHETYPE_LABELS[mascot.archetype]}, numero ${mascot.number}: `
        + 'la trovi fuori dallo stadio nella vista 3D, sul piazzale '
        + 'd’ingresso, in preparazione partita e nel banner punti. '
        + 'Aspetto, divisa e numero si cambiano in Impostazioni → Divise.'));
      grid.append(mascotCard);
    } catch { /* mascotte decorativa */ }
    wrap.append(grid);
    return wrap;
  }

  // --- Editor ---
  const editorBody = el('div', 'stadium-editor-body');
  function renderEditorBody() {
    editorBody.replaceChildren();
    const grid = el('div', 'management-grid stadium-editor-grid');
    const planCard = el('section', 'card stadium-view-card');
    const planHeader = el('div', 'stadium-view-header');
    planHeader.append(el('h4', null, editorViewMode === '3d' ? 'Anteprima 3D' : 'Pianta'));
    const viewHost = el('div', 'stadium-view-host');
    const showEditorMode = (mode) => {
      editorViewMode = mode;
      planHeader.querySelector('h4').textContent = mode === '3d' ? 'Anteprima 3D' : 'Pianta';
      viewHost.replaceChildren(mode === '3d'
        ? editor3d.element
        : stadiumPlan(team, draft.sectors, { interactive: true, onSector: openSectorDialog }));
      editorDescription.hidden = mode !== '3d';
      if (mode === '3d') updateEditor3dView();
    };
    planHeader.append(stadiumViewToggle('Vista editor stadio',
      [['plan', 'Pianta'], ['3d', 'Anteprima 3D']], editorViewMode, showEditorMode));
    planCard.append(planHeader);
    planCard.append(el('p', 'muted',
      'Tocca un settore nella pianta o nell’elenco per cambiare tribuna e servizi. ' +
      'L’anteprima 3D mostra subito la bozza, settori modificati evidenziati.'));
    planCard.append(viewHost, editorDescription, legend());
    showEditorMode(editorViewMode);
    grid.append(planCard);

    const listCard = el('section', 'card');
    listCard.append(el('h4', null, 'Settori'));
    const list = el('div', 'stadium-sector-list');
    for (const sector of SECTORS) {
      const current = draft.sectors[sector.id];
      const button = el('button', 'stadium-sector-row');
      button.type = 'button';
      button.dataset.sectorRow = sector.id;
      button.setAttribute('aria-haspopup', 'dialog');
      const text = el('span', 'stadium-sector-row-text');
      text.append(
        el('strong', null, sector.label),
        el('small', null,
          `${typeLabel(current.type)} · ${fmt(sectorCapacity(sector.id, current.type))} posti` +
          `${current.services.length ? ` · ${current.services.map(serviceLabel).join(', ')}` : ''}`),
      );
      button.append(text, el('span', 'stadium-sector-row-edit', 'Modifica'));
      button.addEventListener('click', () => openSectorDialog(sector.id, button));
      list.append(button);
    }
    listCard.append(list);
    grid.append(listCard);
    editorBody.append(grid);
  }

  const PRESETS = [
    {
      label: 'Compatto',
      apply: (sectors) => SECTORS.forEach((s) => {
        sectors[s.id].type = s.kind === 'side' ? 'covered' : 'none';
      }),
    },
    {
      label: 'Classico',
      apply: (sectors) => SECTORS.forEach((s) => { sectors[s.id].type = 'open'; }),
    },
    {
      label: 'Catino chiuso',
      apply: (sectors) => SECTORS.forEach((s) => { sectors[s.id].type = 'double'; }),
    },
    {
      label: 'Tutto triplo anello',
      apply: (sectors) => SECTORS.forEach((s) => { sectors[s.id].type = 'triple'; }),
    },
    {
      label: 'Due tribune altissime',
      apply: (sectors) => SECTORS.forEach((s) => {
        sectors[s.id].type = (s.id === 'est' || s.id === 'ovest') ? 'double' : 'none';
      }),
    },
  ];

  function editorPanel() {
    const wrap = el('div', 'management-panel');
    wrap.append(draftActions(), summaryCard());
    const presets = el('div', 'chip-group stadium-presets');
    presets.setAttribute('role', 'group');
    presets.setAttribute('aria-label', 'Preset di forma dello stadio');
    for (const preset of PRESETS) {
      const button = el('button', 'chip market-chip', preset.label);
      button.type = 'button';
      button.addEventListener('click', () => {
        preset.apply(draft.sectors);
        for (const sector of SECTORS) {
          const draftSector = draft.sectors[sector.id];
          if (draftSector.type === 'none') draftSector.services = [];
          else if (draftSector.type !== 'double' && draftSector.type !== 'triple') {
            draftSector.services = draftSector.services.filter((id) => id !== 'vip');
          }
        }
        updateDraftUI();
        status.textContent = `Preset “${preset.label}” applicato alla bozza: controlla costo e durata, poi conferma.`;
      });
      presets.append(button);
    }
    wrap.append(presets, editorBody);
    return wrap;
  }

  // --- Servizi (stessa bozza) ---
  const facilitiesHost = el('div');
  function renderFacilities() {
    facilitiesHost.replaceChildren();
    const grid = el('div', 'stadium-facilities-grid');
    for (const facility of FACILITIES) {
      const card = el('section', 'card stadium-facility');
      card.append(el('h4', null, facility.label));
      card.append(el('p', 'muted', facility.description));
      if (facility.id === 'training' || facility.id === 'medical') {
        const now = facilityFactors(stadium.facilities);
        const draftFactors = facilityFactors(draft.facilities);
        const pct = (value) => `${value >= 1 ? '+' : ''}${Math.round((value - 1) * 100)}%`;
        card.append(el('p', null, facility.id === 'training'
          ? `Effetto reale dichiarato: crescita giocatori ${pct(now.trainingGrowthMultiplier)} ora, ${pct(draftFactors.trainingGrowthMultiplier)} in bozza (±4% per livello sopra/sotto 1, uguale per CPU).`
          : `Effetto reale dichiarato: rischio infortuni ${pct(now.injuryRiskMultiplier)} e durata recuperi ${pct(now.recoveryDaysMultiplier)} ora; in bozza ${pct(draftFactors.injuryRiskMultiplier)} / ${pct(draftFactors.recoveryDaysMultiplier)} (uguale per CPU).`));
      }
      card.append(el('p', 'stadium-facility-level',
        `Attuale ${stadium.facilities[facility.id]}/5 · bozza ${draft.facilities[facility.id]}/5`));
      const chips = el('div', 'chip-group');
      chips.setAttribute('role', 'group');
      chips.setAttribute('aria-label', `Livello ${facility.label}`);
      for (let level = 0; level <= 5; level++) {
        const chip = el('button', 'chip market-chip stadium-level-chip', String(level));
        chip.type = 'button';
        chip.dataset.facility = facility.id;
        chip.dataset.level = String(level);
        chip.setAttribute('aria-pressed', String(draft.facilities[facility.id] === level));
        chip.setAttribute('aria-label', `${facility.label} livello ${level}`);
        chip.addEventListener('click', () => {
          draft.facilities[facility.id] = level;
          updateDraftUI();
          document.querySelector(
            `.stadium-level-chip[data-facility="${facility.id}"][data-level="${level}"]`,
          )?.focus?.();
        });
        chips.append(chip);
      }
      card.append(chips);
      grid.append(card);
    }
    facilitiesHost.append(grid);
    const blimpCard = el('section', 'card stadium-blimp');
    blimpCard.append(el('h4', null, BLIMP.label));
    blimpCard.append(el('p', 'muted', BLIMP.description));
    blimpCard.append(el('p', 'stadium-facility-level',
      stadium.extras.blimp
        ? `Attuale: attivo · sponsor dedicato +${formatMoney(BLIMP.annualSponsor)}/anno`
        : `Attuale: non presente · acquisto ${formatMoney(BLIMP.cost)} nel cantiere`));
    const blimpToggle = el('label', 'stadium-option stadium-blimp-toggle');
    const blimpInput = el('input');
    blimpInput.type = 'checkbox';
    blimpInput.dataset.extra = 'blimp';
    blimpInput.checked = draft.extras.blimp;
    blimpInput.addEventListener('change', () => {
      draft.extras.blimp = blimpInput.checked;
      updateDraftUI();
      document.querySelector('[data-extra="blimp"]')?.focus?.();
      status.textContent = blimpInput.checked
        ? 'Dirigibile sponsor aggiunto alla bozza: controlla costo e durata, poi conferma i lavori.'
        : 'Dirigibile sponsor tolto dalla bozza.';
    });
    blimpToggle.append(blimpInput, el('span', null,
      `Dirigibile sponsor nella bozza (${formatMoney(BLIMP.cost)} · +${formatMoney(BLIMP.annualSponsor)}/anno)`));
    blimpCard.append(blimpToggle);
    blimpCard.append(el('p', 'muted',
      'Compare in volo nella vista 3D col marchio dello sponsor. ' +
      `Manutenzione ${BLIMP.weeklyMaintenance.toLocaleString(currentLocale(), { minimumFractionDigits: 3 })} M€/settimana, atmosfera e domanda in lieve aumento.`));
    facilitiesHost.append(blimpCard);
    const services = SECTORS.flatMap((sector) =>
      draft.sectors[sector.id].services.map((id) => `${serviceLabel(id)} (${sector.label})`));
    facilitiesHost.append(el('p', 'muted',
      services.length
        ? `Servizi nella bozza (${services.length}): ${services.join(' · ')}. Si cambiano settore per settore in Editor.`
        : 'Nessun servizio nella bozza: aggiungi bar, ristoranti e negozi settore per settore in Editor.'));
  }

  function servicesPanel() {
    const wrap = el('div', 'management-panel');
    wrap.append(draftActions(), summaryCard(), facilitiesHost);
    return wrap;
  }

  // --- Aspetto: personalizzazione gratuita, zero effetti ---
  function appearancePanel() {
    const wrap = el('div', 'management-panel');
    const grid = el('div', 'stadium-appearance-grid');
    const previewCard = el('section', 'card stadium-view-card');
    previewCard.append(el('h4', null, 'Anteprima'));
    previewCard.append(appearance3d.element, appearanceDescription);
    previewCard.append(el('p', 'muted',
      'Solo estetica: gratis, immediata e senza effetti su atmosfera, domanda, incassi o vantaggio casa.'));
    grid.append(previewCard);

    const controlsCard = el('section', 'card stadium-appearance-controls');
    controlsCard.append(el('h4', null, 'Personalizza'));
    const groups = [
      ['style', 'Stile architettonico'],
      ['seatPattern', 'Motivo dei sedili'],
      ['roofShape', 'Forma del tetto'],
      ['roofColor', 'Copertura e facciata'],
      ['fieldPattern', 'Campo'],
      ['endZones', 'End zone'],
      ['scene', 'Scena'],
    ];
    const syncControls = () => {
      for (const button of controlsCard.querySelectorAll('[data-appearance-key]')) {
        const key = button.dataset.appearanceKey;
        button.setAttribute('aria-pressed',
          String(stadium.appearance[key] === button.dataset.appearanceValue));
      }
      for (const input of controlsCard.querySelectorAll('[data-appearance-toggle]')) {
        input.checked = Boolean(stadium.appearance[input.dataset.appearanceToggle]);
      }
    };
    const applyAppearance = (patch, message) => {
      setStadiumAppearance(state, team, patch);
      ctx.save();
      syncControls();
      updateCurrent3dViews();
      updateEditor3dView();
      status.textContent = message;
    };
    for (const [key, label] of groups) {
      const group = el('div', 'stadium-appearance-group');
      group.append(el('h5', null, label));
      const chips = el('div', 'chip-group');
      chips.setAttribute('role', 'group');
      chips.setAttribute('aria-label', label);
      for (const option of APPEARANCE_OPTIONS[key]) {
        const chip = el('button', 'chip market-chip', option.label);
        chip.type = 'button';
        chip.dataset.appearanceKey = key;
        chip.dataset.appearanceValue = option.id;
        chip.addEventListener('click', () => applyAppearance(
          { [key]: option.id },
          `Aspetto aggiornato: ${label.toLowerCase()} ${option.label.toLowerCase()}. Nessun costo, nessun effetto sul gioco.`,
        ));
        chips.append(chip);
      }
      group.append(chips);
      controlsCard.append(group);
    }
    const toggles = el('div', 'stadium-appearance-group');
    toggles.append(el('h5', null, 'Dettagli'));
    for (const [key, label] of [['midfieldLogo', 'Logo a centrocampo'], ['banners', 'Bandiere e banner']]) {
      const row = el('label', 'stadium-option stadium-appearance-toggle');
      const input = el('input');
      input.type = 'checkbox';
      input.dataset.appearanceToggle = key;
      input.addEventListener('change', () => applyAppearance(
        { [key]: input.checked },
        `Aspetto aggiornato: ${label.toLowerCase()} ${input.checked ? 'attivo' : 'spento'}.`,
      ));
      row.append(input, el('span', null, label));
      toggles.append(row);
    }
    controlsCard.append(toggles);
    const reset = el('button', 'button', 'Ripristina aspetto');
    reset.type = 'button';
    reset.addEventListener('click', () => {
      resetStadiumAppearance(state, team);
      ctx.save();
      syncControls();
      updateCurrent3dViews();
      updateEditor3dView();
      status.textContent = 'Aspetto ripristinato: stile moderno, scena diurna, logo e bandiere attivi.';
    });
    controlsCard.append(reset);
    syncControls();
    grid.append(controlsCard);
    wrap.append(grid);
    return wrap;
  }

  // --- Nome ---
  function namingPanel() {
    const wrap = el('div', 'management-panel');

    // Guida sponsor: prima l'esempio pratico con lo stesso marchio,
    // poi le offerte reali. Penale e clausola playoff devono essere
    // capibili senza conoscere già le percentuali del motore.
    const guide = el('section', 'card stadium-naming-guide');
    guide.append(el('h4', null, 'Come funziona lo sponsor dello stadio'));
    guide.append(el('p', null,
      'Il marchio compra il nome dello stadio per 3-5 stagioni a seconda dell\'offerta e paga in 23 rate a stagione. '
      + 'Per ogni marchio scegli una variante: cambia quanto incassi davvero e quanto costa uscire prima della scadenza. '
      + 'Le offerte reali qui sotto dipendono da marchio, capienza, atmosfera, presenze, playoff e titolo.'));
    guide.append(el('p', 'stadium-naming-example-label',
      'Esempio pratico su 4 stagioni: stesso marchio, variante Standard da 10,0 M€/anno'));
    const variants = el('div', 'stadium-naming-variants');
    const variantExamples = [
      {
        title: 'Sicura · flessibilità',
        lines: [
          'Incassi 8,5 M€ a stagione, garantiti: 34,0 M€ in 4 stagioni.',
          'Penale: 25% del residuo. Uscita subito 8,5 M€; dopo 2 stagioni 4,25 M€.',
          'Sceglila se pensi di ampliare presto lo stadio o rinegoziare a cifre più alte.',
        ],
      },
      {
        title: 'Standard · scelta equilibrata',
        lines: [
          'Incassi 10,0 M€ a stagione, garantiti: 40,0 M€ in 4 stagioni.',
          'Penale: 40% del residuo. Uscita subito 16,0 M€; dopo 2 stagioni 8,0 M€.',
          'Sceglila se lo stadio è già ben sviluppato e non prevedi cambiamenti importanti.',
        ],
      },
      {
        title: 'Aggressiva · scommessa playoff',
        lines: [
          'Nominale 11,5 M€/anno, ma incasso reale 9,775 M€ senza playoff e 10,225 M€ con playoff.',
          'Penale: 55% del residuo. Uscita subito 25,3 M€; dopo 2 stagioni 12,65 M€.',
          'Sceglila solo se sei quasi certo dei playoff e di restare con quel marchio fino a scadenza.',
        ],
      },
    ];
    for (const variant of variantExamples) {
      const card = el('article', 'stadium-naming-variant');
      card.append(el('h5', null, variant.title));
      const list = el('ul');
      for (const line of variant.lines) list.append(el('li', null, line));
      card.append(list);
      variants.append(card);
    }
    guide.append(variants);

    const notes = el('div', 'stadium-naming-notes');
    const penaltyNote = el('article');
    penaltyNote.append(el('h5', null, 'Penale di uscita'));
    const penaltyList = el('ul');
    for (const line of [
      'Si paga se togli lo sponsor o cambi marchio/variante prima della scadenza.',
      'Formula: importo annuo × stagioni rimaste × percentuale della variante.',
      'La stagione corrente conta sempre per intero: la penale scende solo al cambio di stagione, non settimana dopo settimana.',
      'Viene tolta subito dalla cassa e non pesa sul salary cap.',
      'Riselezionare stesso marchio e stessa variante non costa nulla, ma non allunga il contratto.',
    ]) penaltyList.append(el('li', null, line));
    penaltyNote.append(penaltyList);

    const clauseNote = el('article');
    clauseNote.append(el('h5', null, 'Clausola playoff · solo Aggressiva'));
    const clauseList = el('ul');
    for (const line of [
      'Le prime 17 rate valgono l’85% finché non sei ufficialmente tra le qualificate ai playoff.',
      'Quando vengono stabilite le teste di serie, se sei qualificato le ultime 6 rate tornano al 100%.',
      'Le rate già ridotte non vengono rimborsate: per questo con i playoff incassi 10,225 M€, non 11,5 M€.',
      'Se non ti qualifichi, tutte le 23 rate restano all’85%: incassi 9,775 M€.',
      'Se poi vieni eliminato subito, le rate restano piene fino a fine stagione: conta la qualificazione.',
      'La certezza matematica anticipata non basta: la rata piena parte dalle teste di serie ufficiali.',
    ]) clauseList.append(el('li', null, line));
    clauseNote.append(clauseList);
    notes.append(penaltyNote, clauseNote);
    guide.append(notes);
    guide.append(el('p', 'muted stadium-naming-guide-footnote',
      'Esempio con valori contrattuali di partenza: le rate seguono poi l’aumento generico degli introiti. '
      + 'In pratica: Sicura per flessibilità, Standard nella maggior parte dei casi, Aggressiva solo da playoff quasi sicuri.'));
    wrap.append(guide);

    const grid = el('div', 'management-grid');

    const nameCard = el('section', 'card');
    nameCard.append(el('h4', null, 'Nome'));
    nameCard.append(el('p', 'muted', stadium.naming.offerId
      ? `Ora si chiama ${stadium.name} per il naming sponsor. Il nome personale (${stadium.customName}) torna se togli lo sponsor.`
      : 'Il nome personale resta salvato anche se poi vendi il naming a uno sponsor.'));
    const nameLabel = el('label', 'stadium-name-field');
    nameLabel.append(el('span', null, 'Nome personale'));
    const nameInput = el('input');
    nameInput.type = 'text';
    nameInput.maxLength = 48;
    nameInput.value = stadium.customName;
    nameInput.setAttribute('aria-label', 'Nome personale dello stadio');
    nameLabel.append(nameInput);
    const saveName = el('button', 'button primary', 'Salva nome');
    saveName.type = 'button';
    saveName.addEventListener('click', () => {
      if (setStadiumName(state, team, nameInput.value)) {
        refresh(`Nome salvato: ${team.stadium.customName}.`);
      } else {
        status.textContent = 'Il nome non può essere vuoto.';
      }
    });
    nameCard.append(nameLabel, saveName);
    grid.append(nameCard);

    const sponsorCard = el('section', 'card');
    sponsorCard.append(el('h4', null, 'Sponsor'));
    const naming = stadium.naming;
    sponsorCard.append(el('p', 'muted',
      'Offerte reali per la tua squadra. Per ciascuna vedi incasso, penale subito e dopo 2 stagioni. '
      + 'Le CPU firmano da sole, tu scegli.'));
    if (naming.offerId) {
      const variantLabels = { safe: 'Sicura', standard: 'Standard', aggressive: 'Aggressiva' };
      const variant = naming.contract?.variant ?? 'standard';
      const remaining = Math.max(0, (naming.contract?.endSeason ?? state.season) - state.season + 1);
      const qualified = (state.playoffs?.seeds ?? []).includes(team.id);
      const current = el('div', 'stadium-naming-current');
      current.append(el('strong', null, `Contratto attuale: ${naming.name} Stadium`));
      const currentList = el('ul');
      currentList.append(el('li', null,
        `Variante ${variantLabels[variant] ?? variant} · importo nominale ${formatMoney(naming.annual)}/anno · fino al ${naming.contract?.endSeason ?? '—'} (${remaining} ${remaining === 1 ? 'stagione rimasta' : 'stagioni rimaste'}, corrente inclusa).`));
      if (variant === 'aggressive') {
        currentList.append(el('li', null, qualified
          ? 'Clausola playoff: sei qualificato, le rate restanti sono al 100%.'
          : 'Clausola playoff: non sei ancora tra le qualificate ufficiali, le rate sono all’85%.'));
      } else {
        currentList.append(el('li', null, 'Nessuna clausola playoff: importo garantito.'));
      }
      currentList.append(el('li', null,
        `Penale se esci o cambi ora: ${formatMoney(namingExitPenalty(state, team))}${naming.contract?.grace ? ' · grazia migrazione, uscita senza penale' : ''}.`));
      current.append(currentList);
      sponsorCard.append(current);
    } else {
      sponsorCard.append(el('p', null, 'Nessuno sponsor naming attivo.'));
    }
    const offers = el('div', 'stadium-naming-list');
    offers.setAttribute('role', 'radiogroup');
    offers.setAttribute('aria-label', 'Offerte naming sponsor');
    let chosen = naming.offerId
      ? `${naming.offerId}:${naming.contract?.variant ?? 'standard'}` : null;
    const options = [
      { key: null, name: 'Nessuno sponsor', annual: 0, description: `Torna il nome personale: ${stadium.customName}. Penale di uscita ora ${formatMoney(namingExitPenalty(state, team))}.` },
      ...namingOffers(state, team).map((offer) => ({
        ...offer, key: `${offer.offerId}:${offer.variant}`,
      })),
    ];
    for (const offer of options) {
      const label = el('label', 'stadium-option stadium-naming-option');
      const input = el('input');
      input.type = 'radio';
      input.name = 'stadium-naming';
      input.checked = chosen === offer.key;
      input.addEventListener('change', () => { chosen = offer.key; });
      const text = el('span', 'stadium-naming-text');
      text.append(el('strong', null, offer.key
        ? `${offer.name} Stadium · ${offer.variantLabel}` : offer.name));
      if (offer.key) {
        const penaltyAfterTwo = offer.annual * 2 * offer.penaltyRate;
        const incomeLine = offer.variant === 'aggressive'
          ? `Incasso reale: ${formatMoney(offer.annual * 0.85)}/anno senza playoff · ${formatMoney(offer.annual * (17 * 0.85 + 6) / 23)}/anno con playoff (nominale ${formatMoney(offer.annual)}/anno).`
          : `Incasso garantito: ${formatMoney(offer.annual)}/anno · ${formatMoney(offer.annual * offer.years)} in ${offer.years} stagioni.`;
        const clauseLine = offer.variant === 'aggressive'
          ? 'Clausola playoff: prime 17 rate all’85%, ultime 6 al 100% solo se sei tra le qualificate ufficiali; niente rimborso delle rate ridotte.'
          : 'Nessuna clausola playoff: importo garantito.';
        text.append(
          el('small', null, incomeLine),
          el('small', null,
            `Penale uscita: ${Math.round(offer.penaltyRate * 100)}% del residuo · subito ${formatMoney(offer.exitPenalty)} · dopo 2 stagioni ${formatMoney(penaltyAfterTwo)}.`),
          el('small', null, clauseLine),
          el('small', null, offer.description),
        );
      } else {
        text.append(el('small', null, offer.description));
      }
      label.append(input, text);
      offers.append(label);
    }
    const applyNaming = el('button', 'button primary', 'Applica sponsor');
    applyNaming.type = 'button';
    applyNaming.addEventListener('click', () => {
      const [offerId, variant] = chosen ? chosen.split(':') : [null, null];
      if (chooseNaming(state, team, offerId, { variant })) {
        refresh(chosen
          ? `Naming venduto: ora è ${team.stadium.name}, ${formatMoney(team.stadium.naming.annual)}/anno fino al ${team.stadium.naming.contract.endSeason}.`
          : `Sponsor tolto: lo stadio torna ${team.stadium.name}.`);
      } else {
        status.textContent = 'Offerta non valida.';
      }
    });
    sponsorCard.append(offers, applyNaming);
    grid.append(sponsorCard);
    wrap.append(grid);
    return wrap;
  }

  root.append(renderTabs('Sezioni stadio', [
    { label: 'Panoramica', content: overviewPanel() },
    { label: 'Editor', content: editorPanel() },
    { label: 'Servizi', content: servicesPanel() },
    { label: 'Aspetto', content: appearancePanel() },
    { label: 'Nome', content: namingPanel() },
  ], 'management-tabs stadium-tabs'));
  root.append(dialog);
  updateDraftUI();
}
