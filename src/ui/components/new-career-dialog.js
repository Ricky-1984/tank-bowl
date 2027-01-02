// Maschera di avvio carriera: nome, logo e colori scelti dall'utente,
// con anteprima dal vivo. Usata al primo avvio (obbligatoria) e da
// Impostazioni → Nuova carriera (annullabile, il salvataggio resta).
import { LOGO_CATALOG, LOGO_CATEGORIES, logoLabel } from '../../data/names.js';
import { kitSvg, monogramSvg, wordmarkHtml } from './team-kit.js';
import { translateText } from '../i18n.js';
import { getCurrentLanguage } from '../../utils/language.js';

export const TEAM_COLOR_PAIRS = [
  { label: 'Onda e sole', color: '#008e97', accent: '#f26a21' },
  { label: 'Vino e oro', color: '#7a1f2b', accent: '#ffb612' },
  { label: 'Blu notte e rosso', color: '#002244', accent: '#c60c30' },
  { label: 'Foresta e miele', color: '#14532d', accent: '#f2c14e' },
  { label: 'Viola e sabbia', color: '#4b2e83', accent: '#c9b458' },
  { label: 'Nero e argento', color: '#16181d', accent: '#c7ced1' },
  { label: 'Rosso e crema', color: '#aa0000', accent: '#f2ddc4' },
  { label: 'Cielo e arancio', color: '#005f8f', accent: '#fb4f14' },
];

const HEX = /^#[0-9a-f]{6}$/i;

// Firma retrocompatibile: salaryCapMode e conference/division
// sono accettati ma ignorati (cap obbligatorio 132,5 M€ e posizione
// in lega assegnata a sorte all'avvio, nessuna delle due si
// sceglie). Il valore confermato non li contiene, così
// createCareer assegna lo slot casuale dal seed.
export function validateNewCareerChoice({ teamName = '', logo = '', color = '', accent = '', colorsChosen = false, conference, division, salaryCapMode = 'cap130' } = {}) {
  void conference;
  void division;
  void salaryCapMode;
  const errors = {};
  const name = String(teamName).trim().replace(/\s+/g, ' ');
  if (name.length < 2) errors.teamName = 'Scrivi il nome della squadra (almeno 2 caratteri).';
  else if (name.length > 32) errors.teamName = 'Il nome può avere al massimo 32 caratteri.';
  if (!LOGO_CATALOG.some((item) => item.symbol === logo)) errors.logo = 'Scegli un logo dall’elenco.';
  if (!colorsChosen) errors.colors = 'Scegli una coppia di colori o personalizzali.';
  else if (!HEX.test(color) || !HEX.test(accent)) errors.colors = 'Scegli due colori validi.';
  else if (color.toLowerCase() === accent.toLowerCase()) errors.colors = 'Colore principale e secondario devono essere diversi.';
  return {
    valid: Object.keys(errors).length === 0,
    errors,
    value: { teamName: name, logo, color, accent, salaryCapMode: 'cap130' },
  };
}

function readableText(hex) {
  if (!HEX.test(hex)) return '#ffffff';
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 0.42 ? '#111111' : '#ffffff';
}

const normalize = (text) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function openNewCareerDialog({
  initial = {},
  allowCancel = true,
  warning = '',
  confirmLabel = 'Inizia la carriera',
  onConfirm,
} = {}) {
  const opener = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'new-career-dialog';
  dialog.setAttribute('aria-labelledby', 'new-career-title');
  dialog.setAttribute('aria-describedby', 'new-career-description');
  dialog.innerHTML = `
    <form method="dialog" novalidate class="new-career-form">
      <header class="new-career-header">
        <div>
          <h2 id="new-career-title">Crea la tua squadra</h2>
          <p id="new-career-description" class="muted">Scegli nome, logo e colori: potrai cambiarli in seguito. Conference e Division ti vengono assegnate a sorte all'avvio e restano fisse per tutta la carriera. Il salary cap è obbligatorio: 132,5 M€, +1,25% ogni anno.</p>
          ${warning ? '<p class="new-career-warning"></p>' : ''}
        </div>
        <section class="new-career-preview" aria-label="Anteprima squadra">
          <span class="new-career-preview-logo" aria-hidden="true">?</span>
          <strong class="new-career-preview-name">Nome squadra</strong>
          <span class="new-career-preview-detail">Logo da scegliere</span>
          <span class="new-career-identity-preview" aria-hidden="true"></span>
        </section>
      </header>

      <div class="new-career-fields">
        <div class="new-career-field">
          <label for="new-career-name">Nome squadra</label>
          <input id="new-career-name" name="teamName" autocomplete="off" maxlength="40"
            placeholder="Es. Costa Azzurra Sharks" aria-describedby="new-career-name-help new-career-name-error">
          <p id="new-career-name-help" class="muted new-career-help">Da 2 a 32 caratteri.</p>
          <p id="new-career-name-error" class="error new-career-error" role="alert" hidden></p>
        </div>

        <fieldset class="new-career-field" aria-describedby="new-career-colors-error">
          <legend>Colori squadra</legend>
          <div class="new-career-color-pairs" role="group" aria-label="Coppie di colori consigliate"></div>
          <div class="new-career-custom-colors">
            <label>Principale <input name="color" type="color" value="#008e97"></label>
            <label>Secondario <input name="accent" type="color" value="#f26a21"></label>
          </div>
          <p id="new-career-colors-error" class="error new-career-error" role="alert" hidden></p>
        </fieldset>
      </div>

      <fieldset class="new-career-field new-career-league-field" aria-describedby="new-career-league-help">
        <legend>Conference e Division</legend>
        <p class="new-career-league-random"><strong>Posizione casuale, fissa per tutta la carriera</strong></p>
        <p id="new-career-league-help" class="muted new-career-help">All'avvio vieni assegnato a sorte a uno dei 32 slot della lega (Conference East o West, Division Atlantic, Central, Pacific o Mountain) e resti lì: niente scelta e niente rimescolamenti a nuova stagione. Ai playoff vanno 14 squadre, 7 per Conference.</p>
      </fieldset>

      <fieldset class="new-career-field new-career-cap-field" aria-describedby="new-career-cap-help">
        <legend>Salary cap</legend>
        <p class="new-career-cap-mandatory"><strong>Salary cap obbligatorio: 132,5 M€</strong></p>
        <p id="new-career-cap-help" class="muted new-career-help">Nessuna scelta cap libero: il tetto vale per tutte le squadre, sui 53 contratti più cari, sale dell'1,25% ogni anno, gli introiti generici dell'1,6% ogni anno e i diritti TV base sono 62 M€ all'anno.</p>
      </fieldset>

      <fieldset class="new-career-field new-career-logo-field" aria-describedby="new-career-logo-error">
        <legend>Logo</legend>
        <label class="logo-search">Cerca logo
          <input type="search" placeholder="Es. leone, onda, corona" autocomplete="off">
        </label>
        <div class="logo-categories" role="group" aria-label="Categoria loghi"></div>
        <p class="muted logo-count" role="status" aria-live="polite"></p>
        <div class="logo-grid new-career-logo-grid" role="radiogroup" aria-label="Loghi disponibili"></div>
        <p id="new-career-logo-error" class="error new-career-error" role="alert" hidden></p>
      </fieldset>

      <div class="new-career-actions">
        ${allowCancel ? '<button type="button" class="button new-career-cancel">Annulla</button>' : ''}
        <button type="submit" class="button primary new-career-confirm"></button>
      </div>
    </form>`;
  if (warning) dialog.querySelector('.new-career-warning').textContent = warning;
  dialog.querySelector('.new-career-confirm').textContent = confirmLabel;

  const form = dialog.querySelector('form');
  const nameInput = dialog.querySelector('[name=teamName]');
  const colorInput = dialog.querySelector('[name=color]');
  const accentInput = dialog.querySelector('[name=accent]');
  const pairsBox = dialog.querySelector('.new-career-color-pairs');
  const searchInput = dialog.querySelector('.logo-search input');
  const categoriesBox = dialog.querySelector('.logo-categories');
  const logoGrid = dialog.querySelector('.logo-grid');
  const logoCount = dialog.querySelector('.logo-count');
  const preview = dialog.querySelector('.new-career-preview');
  const previewLogo = dialog.querySelector('.new-career-preview-logo');
  const previewName = dialog.querySelector('.new-career-preview-name');
  const previewDetail = dialog.querySelector('.new-career-preview-detail');
  const identityPreview = dialog.querySelector('.new-career-identity-preview');
  const errors = {
    teamName: dialog.querySelector('#new-career-name-error'),
    colors: dialog.querySelector('#new-career-colors-error'),
    logo: dialog.querySelector('#new-career-logo-error'),
  };

  nameInput.value = initial.teamName ?? initial.name ?? '';
  if (HEX.test(initial.color ?? '')) colorInput.value = initial.color;
  if (HEX.test(initial.accent ?? '')) accentInput.value = initial.accent;
  let selectedLogo = initial.logo ?? '';
  let colorsChosen = Boolean(initial.colorsChosen ?? (initial.color && initial.accent));
  let activeCategory = 'Tutte';
  let confirmed = false;

  function showError(key, message = '') {
    errors[key].textContent = message;
    errors[key].hidden = !message;
  }
  function syncPreview() {
    const name = nameInput.value.trim().replace(/\s+/g, ' ');
    previewName.textContent = name || 'Nome squadra';
    previewLogo.textContent = selectedLogo || '?';
    previewDetail.textContent = [
      selectedLogo ? `Logo: ${logoLabel(selectedLogo)}` : 'Logo da scegliere',
      'Posizione casuale in lega a 32',
      'Salary cap obbligatorio 132,5 M€',
    ].join(' · ');
    preview.style.background = colorsChosen
      ? `linear-gradient(135deg, ${colorInput.value} 0 72%, ${accentInput.value} 72% 100%)`
      : 'var(--bg)';
    preview.style.color = colorsChosen ? readableText(colorInput.value) : 'var(--text)';
    previewLogo.style.background = colorsChosen ? colorInput.value : 'var(--surface)';
    previewLogo.style.boxShadow = `inset 0 0 0 5px ${colorsChosen ? accentInput.value : 'var(--border)'}`;
    // Mini kit + monogramma/wordmark coi colori, logo e nome scelti:
    // stessa identità classica con cui partirà la carriera.
    const previewTeam = {
      id: 'user', isUser: true, city: '', name: name || 'Nome squadra',
      color: colorInput.value, accent: accentInput.value,
      logo: selectedLogo || '🏈', personality: 'utente', roster: [],
    };
    identityPreview.innerHTML = `${monogramSvg(previewTeam)}${kitSvg(previewTeam, 'home', { number: 10 })}<span>${wordmarkHtml(previewTeam)}</span>`;
    for (const button of pairsBox.children) {
      const selected = colorsChosen
        && button.dataset.color === colorInput.value
        && button.dataset.accent === accentInput.value;
      button.setAttribute('aria-pressed', String(selected));
    }
  }
  function clearError(key) { showError(key); }

  for (const pair of TEAM_COLOR_PAIRS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'new-career-color-pair';
    button.dataset.color = pair.color;
    button.dataset.accent = pair.accent;
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', `Colori ${pair.label}`);
    button.innerHTML = `<span class="palette-swatches" aria-hidden="true"><span style="background:${pair.color}"></span><span style="background:${pair.accent}"></span></span><span>${pair.label}</span>`;
    button.addEventListener('click', () => {
      colorInput.value = pair.color;
      accentInput.value = pair.accent;
      colorsChosen = true;
      clearError('colors');
      syncPreview();
    });
    pairsBox.append(button);
  }
  for (const input of [colorInput, accentInput]) {
    input.addEventListener('input', () => {
      colorsChosen = true;
      clearError('colors');
      syncPreview();
    });
  }
  nameInput.addEventListener('input', () => { clearError('teamName'); syncPreview(); });
  function renderLogos() {
    const query = normalize(searchInput.value.trim());
    const visible = LOGO_CATALOG.filter((logo) => (
      (activeCategory === 'Tutte' || logo.category === activeCategory)
      && (!query || normalize(`${logo.label} ${logo.category} ${translateText(logo.label, getCurrentLanguage())} ${translateText(logo.category, getCurrentLanguage())}`).includes(query))
    ));
    logoGrid.replaceChildren();
    visible.forEach((logo, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'logo-choice';
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', String(logo.symbol === selectedLogo));
      button.setAttribute('aria-label', `Logo ${logo.label}, categoria ${logo.category}`);
      button.tabIndex = logo.symbol === selectedLogo || (!visible.some((item) => item.symbol === selectedLogo) && index === 0) ? 0 : -1;
      const symbol = document.createElement('span');
      symbol.className = 'logo-preview logo-preview-small';
      symbol.setAttribute('aria-hidden', 'true');
      symbol.textContent = logo.symbol;
      symbol.style.background = colorsChosen ? colorInput.value : 'var(--bg)';
      symbol.style.boxShadow = `inset 0 0 0 4px ${colorsChosen ? accentInput.value : 'var(--border)'}`;
      const label = document.createElement('span');
      label.className = 'logo-choice-name';
      label.textContent = logo.label;
      button.append(symbol, label);
      button.addEventListener('click', () => {
        selectedLogo = logo.symbol;
        clearError('logo');
        renderLogos();
        syncPreview();
        logoGrid.querySelector('[aria-checked="true"]')?.focus();
      });
      logoGrid.append(button);
    });
    logoCount.textContent = visible.length === 1 ? '1 logo' : `${visible.length} loghi`;
    if (!visible.length) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'Nessun logo con questo nome. Prova un’altra parola.';
      logoGrid.append(empty);
    }
  }
  for (const category of ['Tutte', ...LOGO_CATEGORIES]) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip logo-category';
    chip.textContent = category;
    chip.setAttribute('aria-pressed', String(category === activeCategory));
    chip.addEventListener('click', () => {
      activeCategory = category;
      for (const other of categoriesBox.children) other.setAttribute('aria-pressed', String(other === chip));
      renderLogos();
    });
    categoriesBox.append(chip);
  }
  searchInput.addEventListener('input', renderLogos);
  logoGrid.addEventListener('keydown', (event) => {
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    const options = [...logoGrid.querySelectorAll('.logo-choice')];
    const index = options.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const columns = Math.max(1, Math.round(logoGrid.clientWidth / 92));
    const delta = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key] ?? 0;
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? options.length - 1
      : Math.min(options.length - 1, Math.max(0, index + delta));
    options.forEach((option, optionIndex) => { option.tabIndex = optionIndex === next ? 0 : -1; });
    options[next].focus();
  });

  function closeDialog() {
    if (dialog.open) dialog.close();
    else dialog.removeAttribute('open');
  }
  dialog.querySelector('.new-career-cancel')?.addEventListener('click', closeDialog);
  dialog.addEventListener('cancel', (event) => {
    // Primo avvio: la scelta è obbligatoria, Esc non deve saltarla.
    if (!allowCancel) event.preventDefault();
  });
  dialog.addEventListener('click', (event) => {
    if (allowCancel && event.target === dialog) closeDialog();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (!confirmed && opener?.isConnected) opener.focus();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = validateNewCareerChoice({
      teamName: nameInput.value,
      logo: selectedLogo,
      color: colorInput.value,
      accent: accentInput.value,
      colorsChosen,
    });
    showError('teamName', result.errors.teamName);
    showError('colors', result.errors.colors);
    showError('logo', result.errors.logo);
    nameInput.setAttribute('aria-invalid', String(Boolean(result.errors.teamName)));
    if (!result.valid) {
      if (result.errors.teamName) nameInput.focus();
      else if (result.errors.colors) pairsBox.querySelector('button')?.focus();
      else searchInput.focus();
      return;
    }
    confirmed = true;
    closeDialog();
    onConfirm?.(result.value);
  });

  document.body.append(dialog);
  renderLogos();
  syncPreview();
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  nameInput.focus();
  return dialog;
}
