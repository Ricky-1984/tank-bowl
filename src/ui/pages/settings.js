import { el } from '../components/team-badge.js';
import { renderTabs } from '../components/tabs.js';
import { LOGO_CATALOG, LOGO_CATEGORIES, logoLabel } from '../../data/names.js';
import { userTeam, createCareer } from '../../state/game-state.js';
import { exportSave, importSave, clearSaveAsync, backupCurrentSaveAsync } from '../../state/save-load.js';
import { COLOR_THEMES, normalizeColorTheme } from '../theme.js';
import { LANGUAGES, normalizeLanguage } from '../i18n.js';
import { openNewCareerDialog } from '../components/new-career-dialog.js';
import { showConfirmDialog } from '../components/message-dialog.js';
import { setupInstallButton } from '../components/install-app.js';
import { capSummary, formatMoney } from '../../engine/finances.js';
import {
  FACEMASK_STYLES, HELMET_FINISHES, KIT_COLLARS, KIT_MODELS, KIT_PANTS_STRIPES,
  KIT_SLEEVES, KIT_SOCKS, KIT_TYPES, MASCOT_ACCESSORIES, MASCOT_ARCHETYPES,
  MASCOT_ARCHETYPE_LABELS, MASCOT_BUILDS, MASCOT_EXPRESSIONS, MASCOT_FOOTWEAR,
  MASCOT_FUR_TONES, MASCOT_HEADWEAR, MASCOT_KITS, MASCOT_OUTFITS,
  MASCOT_POSES, MASCOT_SIZES, NUMBER_FONTS, WORDMARK_STYLES,
  automaticMascotArchetype, bestSellingJersey, ensureTeamIdentity,
  isCaptain, isNumberRetired, mascotFor, retireNumber,
} from '../../engine/team-identity.js';
import { kitPreviewHtml, monogramSvg, wordmarkHtml } from '../components/team-kit.js';
import { mascotSvg } from '../components/team-mascot.js';

const KIT_LABELS = { home: 'Casa', away: 'Trasferta', alternate: 'Alternativa' };
const KIT_MODEL_LABELS = {
  classica: 'Classica',
  'maniche-strisce': 'Maniche a strisce',
  'spalle-contrasto': 'Spalle a contrasto',
  'banda-diagonale': 'Banda diagonale',
  'pannelli-laterali': 'Pannelli laterali',
  retro: 'Retro',
  'numeri-spalle': 'Numeri sulle spalle',
  'colletto-contrasto': 'Colletto a contrasto',
  monocolore: 'Monocolore',
  'strisce-petto': 'Strisce sul petto',
  'maniche-colorate': 'Maniche colorate',
  gradiente: 'Gradiente',
};
const KIT_COLLAR_LABELS = { v: 'Colletto a V', girocollo: 'Girocollo', polo: 'Polo' };
const KIT_SLEEVE_LABELS = {
  corta: 'Maniche corte', lunga: 'Maniche lunghe', 'senza-maniche': 'Senza maniche',
};
const KIT_PANTS_STRIPE_LABELS = {
  singola: 'Striscia singola', doppia: 'Striscia doppia', nessuna: 'Nessuna striscia',
};
const KIT_SOCK_LABELS = {
  squadra: 'Colori squadra', bianche: 'Bianche', strisce: 'A strisce',
};
const HELMET_FINISH_LABELS = {
  lucido: 'Lucido', opaco: 'Opaco', metallico: 'Metallico',
};
const FACEMASK_STYLE_LABELS = {
  standard: 'Standard', 'griglia-fitta': 'Griglia fitta', aperta: 'Aperta',
};
const NUMBER_FONT_LABELS = {
  classico: 'Classico', universitario: 'Universitario', moderno: 'Moderno',
};
const STYLE_LABELS = {
  classico: 'Classico', moderno: 'Moderno',
  universitario: 'Universitario', aggressivo: 'Aggressivo',
};
const MASCOT_ACCESSORY_LABELS = {
  bandiera: 'Bandiera', pallone: 'Pallone', megafono: 'Megafono',
  tamburo: 'Tamburo', cartello: 'Cartello', sciarpa: 'Sciarpa',
  guantoni: 'Guantoni', trofeo: 'Trofeo', nessuno: 'Nessuno',
};
const MASCOT_POSE_LABELS = {
  saluto: 'Saluto', esultanza: 'Esultanza', muscoli: 'Muscoli',
  corsa: 'Corsa', ballo: 'Ballo', carica: 'Carica', inchino: 'Inchino',
};
const MASCOT_EXPRESSION_LABELS = {
  sorridente: 'Sorridente', fiera: 'Fiera', grintosa: 'Grintosa',
  determinata: 'Determinata', stupita: 'Stupita', ruggente: 'Ruggente',
};
const MASCOT_HEADWEAR_LABELS = {
  nessuno: 'Nessuno', cappellino: 'Cappellino', fascia: 'Fascia',
  occhiali: 'Occhiali da sole', casco: 'Casco', corona: 'Corona',
  cowboy: 'Cappello cowboy', cuffia: 'Cuffia',
};
const MASCOT_FUR_TONE_LABELS = {
  naturale: 'Naturale', squadra: 'Colori squadra', chiaro: 'Chiaro', scuro: 'Scuro',
  bicolore: 'Bicolore', maculato: 'Maculato', metallico: 'Metallico',
};
const MASCOT_OUTFIT_LABELS = {
  divisa: 'Divisa', allenamento: 'Allenamento',
  elegante: 'Elegante', supereroe: 'Supereroe',
};
const MASCOT_BUILD_LABELS = {
  atletica: 'Atletica', massiccia: 'Massiccia', snella: 'Snella',
};
const MASCOT_FOOTWEAR_LABELS = {
  scarpe: 'Scarpe', stivali: 'Stivali', pattini: 'Pattini',
};
const MASCOT_KIT_LABELS = {
  casa: 'Casa', trasferta: 'Trasferta', alternativa: 'Alternativa',
};
const MASCOT_SIZE_LABELS = {
  compatta: 'Compatta', normale: 'Normale', gigante: 'Gigante',
};
const STYLE_HELP = {
  classico: 'Tradizionale e pulito, come le divise storiche.',
  moderno: 'Taglio attuale, lettere inclinate e spaziate.',
  universitario: 'Lettere da college, contorno marcato.',
  aggressivo: 'Inclinato e compatto, impatto da giorno partita.',
};

function identitySelect(label, options, value, onChange) {
  const wrap = el('label', null, label);
  const select = document.createElement('select');
  for (const [optionValue, optionLabel] of options) {
    const option = document.createElement('option');
    option.value = optionValue;
    option.textContent = optionLabel;
    select.append(option);
  }
  select.value = value;
  select.addEventListener('change', () => onChange(select.value));
  wrap.append(select);
  return wrap;
}

// Tab Divise: editor identità completo, salvataggio immediato,
// gratis e senza alcun bonus di gioco o morale.
function renderIdentityEditor(team, ctx) {
  const identity = ensureTeamIdentity(team);
  const root = el('div', 'identity-editor');
  let selectedKit = 'home';
  const status = el('p', 'muted identity-status');
  status.setAttribute('role', 'status');
  const save = (message) => {
    ctx.save();
    status.textContent = message;
  };

  const intro = el('section', 'card identity-card');
  intro.append(el('h3', null, 'Divise e identità'));
  intro.append(el('p', 'muted',
    'Personalizzazione gratis: cambia solo l’aspetto della squadra, nessun bonus in partita o al morale. Ogni modifica si salva subito.'));
  if (identity.championPatchSeason) {
    intro.append(el('p', null,
      `Campioni ${identity.championPatchSeason}: titolo da difendere.`));
  }
  const selector = el('div', 'identity-kit-selector');
  selector.setAttribute('role', 'group');
  selector.setAttribute('aria-label', 'Divisa da modificare');
  intro.append(selector, status);
  root.append(intro);

  const grid = el('div', 'identity-editor-grid');
  const previewCard = el('section', 'card identity-card');
  const previewBox = el('div', 'identity-preview-box');
  previewCard.append(el('h3', null, 'Anteprima'), previewBox);
  const controlsCard = el('section', 'card identity-card');
  const controls = el('div', 'identity-controls');
  controlsCard.append(el('h3', null, 'Dettagli divisa'), controls);
  grid.append(previewCard, controlsCard);
  root.append(grid);

  function renderKit() {
    for (const button of selector.children) {
      button.setAttribute('aria-pressed', String(button.dataset.kit === selectedKit));
    }
    const kit = identity.kits[selectedKit];
    const best = bestSellingJersey(team);
    const previewPlayer = best?.player ?? team.roster?.[0];
    previewBox.innerHTML = kitPreviewHtml(team, selectedKit, {
      number: previewPlayer?.number ?? 10,
      name: previewPlayer?.lastName ?? previewPlayer?.name ?? '',
      captain: previewPlayer ? isCaptain(team, previewPlayer) : false,
    });
    controls.replaceChildren();
    const update = (field) => (value) => {
      kit[field] = value;
      renderKit();
      save(`${KIT_LABELS[selectedKit]} aggiornata e salvata.`);
    };
    controls.append(
      identitySelect('Modello maglia',
        KIT_MODELS.map((model) => [model, KIT_MODEL_LABELS[model]]),
        kit.model, update('model')),
      identitySelect('Colletto',
        KIT_COLLARS.map((item) => [item, KIT_COLLAR_LABELS[item]]),
        kit.collar, update('collar')),
      identitySelect('Maniche',
        KIT_SLEEVES.map((item) => [item, KIT_SLEEVE_LABELS[item]]),
        kit.sleeves, update('sleeves')),
      identitySelect('Casco', [
        ['primary', 'Colore principale'], ['accent', 'Colore secondario'],
        ['white', 'Bianco'], ['black', 'Nero'],
      ], kit.helmetShell, update('helmetShell')),
      identitySelect('Striscia casco', [
        ['none', 'Nessuna'], ['single', 'Singola'], ['double', 'Doppia'],
      ], kit.helmetStripe, update('helmetStripe')),
      identitySelect('Griglia casco', [
        ['accent', 'Colore secondario'], ['grey', 'Grigia'], ['black', 'Nera'],
      ], kit.facemask, update('facemask')),
      identitySelect('Tipo griglia',
        FACEMASK_STYLES.map((item) => [item, FACEMASK_STYLE_LABELS[item]]),
        kit.facemaskStyle, update('facemaskStyle')),
      identitySelect('Finitura casco',
        HELMET_FINISHES.map((item) => [item, HELMET_FINISH_LABELS[item]]),
        kit.helmetFinish, update('helmetFinish')),
      identitySelect('Numeri', [
        ['solid', 'Pieni'], ['outline', 'Contorno'], ['shadow', 'Con ombra'],
      ], kit.numberStyle, update('numberStyle')),
      identitySelect('Carattere numeri',
        NUMBER_FONTS.map((item) => [item, NUMBER_FONT_LABELS[item]]),
        kit.numberFont, update('numberFont')),
      identitySelect('Pantaloni', [
        ['primary', 'Colore principale'], ['accent', 'Colore secondario'],
        ['white', 'Bianchi'],
      ], kit.pants, update('pants')),
      identitySelect('Striscia pantaloni',
        KIT_PANTS_STRIPES.map((item) => [item, KIT_PANTS_STRIPE_LABELS[item]]),
        kit.pantsStripe, update('pantsStripe')),
      identitySelect('Calze',
        KIT_SOCKS.map((item) => [item, KIT_SOCK_LABELS[item]]),
        kit.socks, update('socks')),
    );
    const logoCheck = el('label', 'identity-check');
    const logoInput = document.createElement('input');
    logoInput.type = 'checkbox';
    logoInput.checked = kit.helmetLogo;
    logoInput.addEventListener('change', () => update('helmetLogo')(logoInput.checked));
    logoCheck.append(logoInput, el('span', null, 'Monogramma sul casco'));
    controls.append(logoCheck);
    const visorCheck = el('label', 'identity-check');
    const visorInput = document.createElement('input');
    visorInput.type = 'checkbox';
    visorInput.checked = kit.visor;
    visorInput.addEventListener('change', () => update('visor')(visorInput.checked));
    visorCheck.append(visorInput, el('span', null, 'Visiera casco'));
    controls.append(visorCheck);
    if (selectedKit === 'alternate') {
      const invert = el('button', 'button', 'Inverti colori alternativa');
      invert.type = 'button';
      invert.addEventListener('click', () => {
        kit.colorSwap = !kit.colorSwap;
        renderKit();
        save('Colori alternativa invertiti e salvati.');
      });
      controls.append(invert);
    }
  }
  for (const type of KIT_TYPES) {
    const button = el('button', 'button', KIT_LABELS[type]);
    button.type = 'button';
    button.dataset.kit = type;
    button.setAttribute('aria-pressed', String(type === selectedKit));
    button.addEventListener('click', () => {
      selectedKit = type;
      renderKit();
    });
    selector.append(button);
  }
  renderKit();

  // Monogramma e wordmark.
  const brandCard = el('section', 'card identity-card');
  brandCard.append(el('h3', null, 'Monogramma e nome'));
  const brandGrid = el('div', 'identity-brand-grid');
  const brandControls = el('div', 'identity-controls');
  const brandPreview = el('div', 'identity-brand-preview');
  const styleHelp = el('p', 'muted');
  function renderBrand() {
    brandPreview.innerHTML = `${monogramSvg(team)}<span>${wordmarkHtml(team)}</span>`;
    styleHelp.textContent = STYLE_HELP[identity.wordmarkStyle] ?? '';
  }
  brandControls.append(
    identitySelect('Stile monogramma',
      WORDMARK_STYLES.map((style) => [style, STYLE_LABELS[style]]),
      identity.monogramStyle,
      (value) => { identity.monogramStyle = value; renderBrand(); save('Monogramma aggiornato e salvato.'); }),
    identitySelect('Stile wordmark',
      WORDMARK_STYLES.map((style) => [style, STYLE_LABELS[style]]),
      identity.wordmarkStyle,
      (value) => { identity.wordmarkStyle = value; renderBrand(); save('Wordmark aggiornato e salvato.'); }),
    styleHelp,
  );
  brandGrid.append(brandPreview, brandControls);
  brandCard.append(brandGrid);
  renderBrand();
  root.append(brandCard);

  // Mascotte: nome, archetipo, accessorio, posa, espressione,
  // copricapo, manto, divisa, numero e taglia. Gratis, nessun
  // bonus; si vede in preparazione partita, banner punti, campioni,
  // Panoramica stadio e fuori dallo stadio 3D, sul piazzale.
  const mascotCard = el('section', 'card identity-card identity-mascot-card');
  mascotCard.append(el('h3', null, 'Mascotte'));
  mascotCard.append(el('p', 'muted',
    'Personalizza nome, aspetto, divisa e numero. La vedi in preparazione '
    + 'partita, nel banner punti, nella modale campioni e fuori dallo '
    + 'stadio 3D, sul piazzale d’ingresso. Gratis, nessun bonus in partita.'));
  const mascotGrid = el('div', 'identity-mascot-grid');
  const mascotPreview = el('div', 'identity-mascot-preview');
  const mascotControls = el('div', 'identity-controls identity-mascot-controls');
  function renderMascot() {
    const mascot = mascotFor(team);
    mascotPreview.innerHTML = mascotSvg(team);
    const name = el('div', 'identity-mascot-name', mascot.name);
    const sub = el('div', 'muted identity-mascot-sub',
      `${MASCOT_ARCHETYPE_LABELS[mascot.archetype]} · numero ${mascot.number}`
      + ` · ${MASCOT_EXPRESSION_LABELS[mascot.expression]}`);
    mascotPreview.append(name, sub);
    mascotControls.replaceChildren();
    const nameLabel = el('label', null, 'Nome mascotte');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 24;
    nameInput.value = identity.mascot.name;
    nameInput.setAttribute('aria-label', 'Nome mascotte');
    nameInput.addEventListener('change', () => {
      identity.mascot.name = nameInput.value;
      ensureTeamIdentity(team);
      renderMascot();
      save('Mascotte aggiornata e salvata.');
    });
    nameLabel.append(nameInput);
    const numberLabel = el('label', null, 'Numero maglia (0-99)');
    const numberInput = document.createElement('input');
    numberInput.type = 'number';
    numberInput.min = '0'; numberInput.max = '99'; numberInput.step = '1';
    numberInput.inputMode = 'numeric';
    numberInput.value = String(Number(identity.mascot.number));
    numberInput.setAttribute('aria-label', 'Numero maglia mascotte');
    numberInput.addEventListener('change', () => {
      identity.mascot.number = numberInput.value;
      ensureTeamIdentity(team);
      renderMascot();
      save('Mascotte aggiornata e salvata.');
    });
    numberLabel.append(numberInput);
    const mascotSelect = (label, items, labels, key) => identitySelect(label,
      items.map((item) => [item, labels[item]]),
      identity.mascot[key],
      (value) => {
        identity.mascot[key] = value;
        renderMascot();
        save('Mascotte aggiornata e salvata.');
      });
    const autoLabel = `Automatico (${MASCOT_ARCHETYPE_LABELS[automaticMascotArchetype(team)]})`;
    mascotControls.append(
      nameLabel,
      identitySelect('Archetipo',
        [['auto', autoLabel],
          ...MASCOT_ARCHETYPES.map((item) => [item, MASCOT_ARCHETYPE_LABELS[item]])],
        identity.mascot.archetype,
        (value) => {
          identity.mascot.archetype = value;
          renderMascot();
          save('Mascotte aggiornata e salvata.');
        }),
      mascotSelect('Accessorio', MASCOT_ACCESSORIES, MASCOT_ACCESSORY_LABELS, 'accessory'),
      mascotSelect('Posa', MASCOT_POSES, MASCOT_POSE_LABELS, 'pose'),
      mascotSelect('Espressione', MASCOT_EXPRESSIONS, MASCOT_EXPRESSION_LABELS, 'expression'),
      mascotSelect('Copricapo', MASCOT_HEADWEAR, MASCOT_HEADWEAR_LABELS, 'headwear'),
      mascotSelect('Manto', MASCOT_FUR_TONES, MASCOT_FUR_TONE_LABELS, 'furTone'),
      mascotSelect('Divisa', MASCOT_KITS, MASCOT_KIT_LABELS, 'kit'),
      mascotSelect('Outfit', MASCOT_OUTFITS, MASCOT_OUTFIT_LABELS, 'outfit'),
      mascotSelect('Corporatura', MASCOT_BUILDS, MASCOT_BUILD_LABELS, 'build'),
      mascotSelect('Calzature', MASCOT_FOOTWEAR, MASCOT_FOOTWEAR_LABELS, 'footwear'),
      numberLabel,
      mascotSelect('Taglia', MASCOT_SIZES, MASCOT_SIZE_LABELS, 'size'),
    );
  }
  mascotGrid.append(mascotPreview, mascotControls);
  mascotCard.append(mascotGrid);
  renderMascot();
  root.append(mascotCard);

  // Capitano e numeri ritirati.
  const honoursCard = el('section', 'card identity-card');
  honoursCard.append(el('h3', null, 'Capitano e numeri ritirati'));
  const honours = el('div', 'identity-controls');
  const roster = [...(team.roster ?? [])].sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
  honours.append(identitySelect('Capitano (patch C)',
    roster.map((player) => [
      player.id,
      `#${player.number} ${player.name} · ${player.role} · ${player.overall}`,
    ]),
    identity.captainId,
    (value) => { identity.captainId = value; renderKit(); save('Capitano aggiornato e salvato.'); }));

  const eligible = roster.filter((player) => (player.age >= 32 || player.overall >= 85)
    && !isNumberRetired(team, player.number));
  const retireWrap = el('div', 'identity-controls');
  let retireSelect = null;
  if (eligible.length) {
    const label = el('label', null, 'Ritira un numero (età 32+ o overall 85+)');
    retireSelect = document.createElement('select');
    for (const player of eligible) {
      const option = document.createElement('option');
      option.value = player.id;
      option.textContent = `#${player.number} ${player.name} · ${player.role} · ${player.overall} · ${player.age} anni`;
      retireSelect.append(option);
    }
    label.append(retireSelect);
    const retireButton = el('button', 'button', 'Ritira numero');
    retireButton.type = 'button';
    retireButton.addEventListener('click', async () => {
      const player = eligible.find((item) => item.id === retireSelect.value);
      if (!player) return;
      if (!await showConfirmDialog({
        title: `Ritirare il numero ${player.number}?`,
        message: `Il numero ${player.number} di ${player.name} entra tra i numeri ritirati della squadra.`,
        confirmLabel: 'Ritira numero',
        opener: retireButton,
      })) return;
      const entry = retireNumber(team, player, ctx.state.season);
      if (entry) {
        ctx.save();
        status.textContent = `Numero ${entry.number} ritirato per ${entry.playerName}.`;
        renderRetired();
        [...retireSelect.children].find((option) => option.value === player.id)?.remove();
        if (!retireSelect.children.length) retireWrap.replaceChildren(
          el('p', 'muted', 'Nessun altro giocatore idoneo al ritiro del numero.'));
      }
    });
    retireWrap.append(label, retireButton);
  } else {
    retireWrap.append(el('p', 'muted',
      'Nessun giocatore idoneo: serve età 32+ oppure overall 85+.'));
  }
  honours.append(retireWrap);
  const retiredBox = el('div', 'identity-retired');
  function renderRetired() {
    retiredBox.replaceChildren(el('h4', null, 'Numeri ritirati'));
    if (!identity.retiredNumbers.length) {
      retiredBox.append(el('p', 'muted', 'Nessun numero ritirato finora.'));
      return;
    }
    const list = el('ul', 'identity-retired-list');
    for (const entry of identity.retiredNumbers) {
      list.append(el('li', null,
        `#${entry.number} ${entry.playerName}${entry.season ? ` · ritirato nel ${entry.season}` : ''}`));
    }
    retiredBox.append(list);
  }
  renderRetired();
  honours.append(retiredBox);
  honoursCard.append(honours);
  root.append(honoursCard);
  return root;
}

// Tab iniziale da deep-link (#/impostazioni/divise dall'hub Squadra);
// senza parametro resta Aspetto, come dall'ingranaggio in header.
const SETTINGS_TABS = ['aspetto', 'squadra', 'divise', 'salvataggio', 'app'];

export function renderSettings(root, ctx, initialTab = 'aspetto') {
  const team = userTeam(ctx.state);
  let identityEditor = null;
  root.append(el('h2', null, 'Impostazioni'));
  const form = el('form', 'card controls');
  form.innerHTML = `
    <label>Nome squadra <input name="teamName" required maxlength="32"></label>
    <label>Colore principale <input name="color" type="color"></label>
    <label>Colore secondario <input name="accent" type="color"></label>
    <div class="logo-field settings-wide">
      <span class="field-label" id="logo-label">Logo</span>
      <div class="logo-current">
        <span class="logo-preview" aria-hidden="true"></span>
        <span class="logo-current-name"></span>
        <button type="button" class="button logo-open" aria-haspopup="dialog">Scegli logo</button>
      </div>
      <input type="hidden" name="logo">
    </div>
    <p class="muted settings-wide salary-cap-mode"></p>
    <button type="submit" class="button primary">Salva impostazioni</button>
    <p class="muted" role="status"></p>`;
  const cap = capSummary(ctx.state, team);
  form.querySelector('.salary-cap-mode').textContent = `Modalità economica: salary cap obbligatorio ${formatMoney(cap.cap)} · spazio cap ${formatMoney(cap.capSpace)}.`;
  form.querySelector('[name=teamName]').value = team.name;
  form.querySelector('[name=color]').value = team.color;
  form.querySelector('[name=accent]').value = team.accent;
  const logoInput = form.querySelector('[name=logo]');
  const logoPreview = form.querySelector('.logo-preview');
  const logoName = form.querySelector('.logo-current-name');
  const colorInput = form.querySelector('[name=color]');
  const accentInput = form.querySelector('[name=accent]');
  let selectedLogo = team.logo;
  function paintLogoPreview(node, symbol) {
    node.textContent = symbol;
    node.style.background = colorInput.value;
    node.style.boxShadow = `inset 0 0 0 4px ${accentInput.value}`;
  }
  function syncLogo() {
    logoInput.value = selectedLogo;
    paintLogoPreview(logoPreview, selectedLogo);
    logoName.textContent = logoLabel(selectedLogo);
  }
  colorInput.addEventListener('input', syncLogo);
  accentInput.addEventListener('input', syncLogo);
  syncLogo();

  // Modale scelta logo: ricerca per nome, categorie, griglia con anteprima
  // nei colori squadra. Niente griglia infinita nella pagina Impostazioni.
  const logoDialog = document.createElement('dialog');
  logoDialog.className = 'logo-dialog';
  logoDialog.setAttribute('aria-labelledby', 'logo-dialog-title');
  logoDialog.innerHTML = `
    <h2 id="logo-dialog-title">Scegli il logo</h2>
    <label class="logo-search">Cerca per nome
      <input type="search" placeholder="Es. leone, onda, corona" autocomplete="off">
    </label>
    <div class="logo-categories" role="group" aria-label="Categoria loghi"></div>
    <p class="muted logo-count" role="status" aria-live="polite"></p>
    <div class="logo-grid" role="radiogroup" aria-label="Loghi disponibili"></div>
    <div class="logo-dialog-actions"><button type="button" class="button logo-close">Chiudi</button></div>`;
  root.append(logoDialog);
  const searchInput = logoDialog.querySelector('.logo-search input');
  const categoriesBox = logoDialog.querySelector('.logo-categories');
  const logoGrid = logoDialog.querySelector('.logo-grid');
  const logoCount = logoDialog.querySelector('.logo-count');
  let activeCategory = 'Tutte';
  const normalize = (text) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function renderLogos() {
    const query = normalize(searchInput.value.trim());
    const visible = LOGO_CATALOG.filter((logo) =>
      (activeCategory === 'Tutte' || logo.category === activeCategory) &&
      (!query || normalize(`${logo.label} ${logo.category}`).includes(query)));
    logoGrid.replaceChildren();
    for (const logo of visible) {
      const button = el('button', 'logo-choice');
      button.type = 'button';
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', String(logo.symbol === selectedLogo));
      button.setAttribute('aria-label', `Logo ${logo.label}, categoria ${logo.category}`);
      const preview = el('span', 'logo-preview logo-preview-small');
      preview.setAttribute('aria-hidden', 'true');
      paintLogoPreview(preview, logo.symbol);
      button.append(preview, el('span', 'logo-choice-name', logo.label));
      button.addEventListener('click', () => {
        selectedLogo = logo.symbol;
        syncLogo();
        logoDialog.close();
      });
      logoGrid.append(button);
    }
    logoCount.textContent = visible.length === 1 ? '1 logo' : `${visible.length} loghi`;
    if (!visible.length) logoGrid.append(el('p', 'muted', 'Nessun logo con questo nome. Prova un’altra parola.'));
  }
  for (const category of ['Tutte', ...LOGO_CATEGORIES]) {
    const chip = el('button', 'chip logo-category', category);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(category === activeCategory));
    chip.addEventListener('click', () => {
      activeCategory = category;
      for (const other of categoriesBox.children) other.setAttribute('aria-pressed', String(other === chip));
      renderLogos();
    });
    categoriesBox.append(chip);
  }
  searchInput.addEventListener('input', renderLogos);
  const logoOpen = form.querySelector('.logo-open');
  logoOpen.addEventListener('click', () => {
    renderLogos();
    logoDialog.showModal();
    searchInput.focus();
  });
  logoDialog.querySelector('.logo-close').addEventListener('click', () => logoDialog.close());
  logoDialog.addEventListener('click', (event) => { if (event.target === logoDialog) logoDialog.close(); });
  logoDialog.addEventListener('close', () => logoOpen.focus());

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    team.name = String(data.get('teamName')).trim() || team.name;
    team.color = String(data.get('color'));
    team.accent = String(data.get('accent'));
    team.logo = String(data.get('logo'));
    ctx.save();
    // Anteprima Divise allineata a nome/colori/logo appena salvati.
    if (identityEditor) {
      const fresh = renderIdentityEditor(team, ctx);
      identityEditor.replaceWith(fresh);
      identityEditor = fresh;
    }
    form.querySelector('[role=status]').textContent = 'Impostazioni salvate.';
  });

  // Aspetto: tema e palette nella stessa pagina Impostazioni,
  // applicati subito (niente pulsante colori in header né modale).
  const appearanceCard = el('section', 'card appearance-card');
  appearanceCard.append(el('h3', null, 'Aspetto'));
  appearanceCard.append(el('p', 'muted', 'Tema e palette si applicano subito e restano salvati.'));
  appearanceCard.append(el('h4', null, 'Tema'));
  const themeOptions = el('div', 'theme-options');
  themeOptions.setAttribute('role', 'radiogroup');
  themeOptions.setAttribute('aria-label', 'Tema');
  for (const [theme, label] of [['dark', '🌙 Scuro'], ['light', '☀️ Chiaro']]) {
    const option = el('button', 'theme-option', label);
    option.type = 'button';
    option.dataset.theme = theme;
    option.setAttribute('role', 'radio');
    option.setAttribute('aria-checked', String(ctx.state.settings.theme === theme));
    option.addEventListener('click', () => ctx.applyTheme(theme));
    themeOptions.append(option);
  }
  appearanceCard.append(themeOptions);
  appearanceCard.append(el('h4', null, 'Lingua'));
  appearanceCard.append(el('p', 'muted', 'La lingua si applica subito e resta salvata su questo dispositivo.'));
  const languageOptions = el('div', 'theme-options language-options');
  languageOptions.setAttribute('role', 'radiogroup');
  languageOptions.setAttribute('aria-label', 'Lingua');
  for (const language of LANGUAGES) {
    const option = el('button', 'theme-option language-option', language.label);
    option.type = 'button';
    option.dataset.language = language.id;
    option.setAttribute('role', 'radio');
    option.setAttribute('aria-checked', String(normalizeLanguage(ctx.state.settings.language) === language.id));
    option.addEventListener('click', () => ctx.applyLanguage?.(language.id));
    languageOptions.append(option);
  }
  appearanceCard.append(languageOptions);
  appearanceCard.append(el('h4', null, 'Palette colori'));
  const paletteGrid = el('div', 'palette-grid');
  paletteGrid.setAttribute('role', 'radiogroup');
  paletteGrid.setAttribute('aria-label', 'Palette colori');
  const currentPalette = normalizeColorTheme(ctx.state.settings.colorTheme);
  for (const palette of COLOR_THEMES) {
    const option = el('button', 'palette-option');
    option.type = 'button';
    option.dataset.palette = palette.id;
    option.setAttribute('role', 'radio');
    option.setAttribute('aria-checked', String(palette.id === currentPalette));
    option.innerHTML = `<span class="palette-swatches" aria-hidden="true"><span style="background:${palette.primary}"></span><span style="background:${palette.secondary}"></span></span><span>${palette.label}</span>`;
    option.addEventListener('click', () => ctx.applyColorTheme(palette.id));
    paletteGrid.append(option);
  }
  appearanceCard.append(paletteGrid);

  const saveCard = el('section', 'card controls');
  saveCard.append(el('h3', null, 'Salvataggio'));
  saveCard.append(el('p', 'muted', 'Salvataggio automatico su questo dispositivo. Esporta il file per backup o cambio computer.'));
  const exportButton = el('button', 'button', 'Esporta salvataggio');
  exportButton.type = 'button';
  exportButton.addEventListener('click', () => {
    const blob = new Blob([exportSave(ctx.state)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `tank-bowl-${team.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${ctx.state.season}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  });
  const importLabel = el('label', null, 'Importa salvataggio');
  const importInput = document.createElement('input');
  importInput.type = 'file';
  importInput.accept = 'application/json';
  importInput.addEventListener('change', async () => {
    try {
      const imported = importSave(await importInput.files[0].text());
      if (!await showConfirmDialog({
        title: 'Importare il salvataggio?',
        message: 'Importare questo salvataggio sostituisce la carriera attuale. '
          + 'Ne conservo comunque una copia di sicurezza.',
        confirmLabel: 'Importa e sostituisci',
        danger: true,
        opener: importInput,
      })) {
        importInput.value = '';
        return;
      }
      await backupCurrentSaveAsync();
      ctx.replaceState(imported);
      location.hash = '#/home';
    } catch {
      saveCard.append(el('p', 'error', 'File non valido: salvataggio non importato.'));
    }
  });
  importLabel.append(importInput);
  const resetButton = el('button', 'button danger', 'Nuova carriera (cancella salvataggio)');
  resetButton.type = 'button';
  resetButton.addEventListener('click', () => {
    // Prima la maschera di scelta: annullando, la carriera attuale resta.
    openNewCareerDialog({
      initial: { teamName: team.name, logo: team.logo, color: team.color, accent: team.accent },
      warning: 'Confermando, il salvataggio attuale viene cancellato e sostituito dalla nuova carriera.',
      confirmLabel: 'Cancella e inizia',
      onConfirm: async (choice) => {
        await backupCurrentSaveAsync();
        await clearSaveAsync();
        ctx.replaceState(createCareer({ ...choice, seed: `carriera-${Date.now()}` }));
        location.hash = '#/home';
      },
    });
  });
  const saveActions = el('div', 'save-actions');
  saveActions.append(exportButton, importLabel, resetButton);
  saveCard.append(saveActions);

  // App installabile: dopo la prima installazione si gioca offline.
  const appCard = el('section', 'card controls');
  appCard.append(el('h3', null, 'App e offline'));
  appCard.append(el('p', 'muted',
    'Installa Tank Bowl come app su questo dispositivo per giocare anche senza connessione. La prima installazione e gli aggiornamenti richiedono la connessione; salvataggio e partite restano su questo dispositivo.'));
  const installButton = el('button', 'button primary', 'Scarica e installa');
  installButton.type = 'button';
  const installStatus = el('p', 'muted');
  installStatus.setAttribute('role', 'status');
  const offlineStatus = el('p', 'muted offline-status');
  offlineStatus.setAttribute('role', 'status');
  const appActions = el('div', 'save-actions');
  const landingLink = el('a', 'button', 'Pagina iniziale');
  landingLink.href = 'index.html?vetrina=1';
  appActions.append(installButton, landingLink);
  appCard.append(appActions, installStatus, offlineStatus);
  setupInstallButton(installButton, installStatus, offlineStatus);
  root.append(renderTabs('Sezioni impostazioni', [
    { label: 'Aspetto', content: appearanceCard },
    { label: 'Squadra', content: form },
    { label: 'Divise', content: (identityEditor = renderIdentityEditor(team, ctx)) },
    { label: 'Salvataggio', content: saveCard },
    { label: 'App', content: appCard },
  ], 'management-tabs settings-tabs', {
    initialIndex: Math.max(0, SETTINGS_TABS.indexOf(initialTab)),
  }));
}
