import { el } from '../components/team-badge.js';
import { renderTabs } from '../components/tabs.js';
import { LOGO_CATALOG, LOGO_CATEGORIES, logoLabel } from '../../data/names.js';
import { userTeam, createCareer } from '../../state/game-state.js';
import { exportSave, importSave, clearSave, backupCurrentSave } from '../../state/save-load.js';
import { COLOR_THEMES, normalizeColorTheme } from '../theme.js';
import { openNewCareerDialog } from '../components/new-career-dialog.js';
import { capSummary, formatMoney } from '../../engine/finances.js';

export function renderSettings(root, ctx) {
  const team = userTeam(ctx.state);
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
    <label>Tema
      <select name="theme">
        <option value="auto">Automatico (sistema)</option>
        <option value="light">Chiaro</option>
        <option value="dark">Scuro</option>
      </select>
    </label>
    <fieldset class="palette-field settings-wide"><legend>Palette colori (chiara e scura)</legend><div class="palette-grid"></div></fieldset>
    <label class="check"><input type="checkbox" name="animations"> Animazioni punti</label>
    <button type="submit" class="button primary">Salva impostazioni</button>
    <p class="muted" role="status"></p>`;
  const cap = capSummary(ctx.state, team);
  form.querySelector('.salary-cap-mode').textContent = cap.cap === null
    ? 'Modalità economica: cap libero (scelta bloccata per questa carriera).'
    : `Modalità economica: salary cap ${formatMoney(cap.cap)} · spazio cap ${formatMoney(cap.capSpace)} (scelta bloccata per questa carriera).`;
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
    <div class="palette-panel-actions"><button type="button" class="button logo-close">Chiudi</button></div>`;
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

  const paletteGrid = form.querySelector('.palette-grid');
  const currentPalette = normalizeColorTheme(ctx.state.settings.colorTheme);
  for (const palette of COLOR_THEMES) {
    const label = el('label', 'palette-choice');
    label.innerHTML = `<input type="radio" name="colorTheme" value="${palette.id}">
      <span class="palette-swatches" aria-hidden="true"><span style="background:${palette.primary}"></span><span style="background:${palette.secondary}"></span></span>
      <span>${palette.label}</span>`;
    const input = label.querySelector('input');
    input.checked = palette.id === currentPalette;
    input.addEventListener('change', () => ctx.applyColorTheme(palette.id));
    paletteGrid.append(label);
  }
  const themeSelect = form.querySelector('[name=theme]');
  themeSelect.value = ctx.state.settings.theme ?? 'auto';
  // Il tema si applica subito e resta salvato, senza aspettare il pulsante Salva.
  themeSelect.addEventListener('change', () => ctx.applyTheme(themeSelect.value));
  form.querySelector('[name=animations]').checked = ctx.state.settings.animations;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    team.name = String(data.get('teamName')).trim() || team.name;
    team.color = String(data.get('color'));
    team.accent = String(data.get('accent'));
    team.logo = String(data.get('logo'));
    ctx.applyTheme(String(data.get('theme')));
    ctx.applyColorTheme(String(data.get('colorTheme')));
    ctx.state.settings.animations = data.get('animations') === 'on';
    ctx.save();
    form.querySelector('[role=status]').textContent = 'Impostazioni salvate.';
  });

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
      if (!window.confirm('Importare questo salvataggio sostituisce la carriera attuale '
        + '(ne conservo una copia di sicurezza). Continuare?')) {
        importInput.value = '';
        return;
      }
      backupCurrentSave();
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
      onConfirm: (choice) => {
        backupCurrentSave();
        clearSave();
        ctx.replaceState(createCareer({ ...choice, seed: `carriera-${Date.now()}` }));
        location.hash = '#/home';
      },
    });
  });
  const saveActions = el('div', 'save-actions');
  saveActions.append(exportButton, importLabel, resetButton);
  saveCard.append(saveActions);

  // PWA: installazione app (se il browser la offre) + offline.
  const pwaCard = el('section', 'card controls');
  pwaCard.append(el('h3', null, 'App'));
  pwaCard.append(el('p', 'muted',
    'Tank Bowl si installa sul desktop in una sua finestra e funziona anche offline: salvataggio e partite restano sul dispositivo.'));
  const installButton = el('button', 'button', 'Installa Tank Bowl');
  installButton.type = 'button';
  const installStatus = el('p', 'muted', window.__tankBowlInstallPrompt
    ? 'Installazione disponibile su questo browser.'
    : 'Se il pulsante non è attivo, usa “Aggiungi a schermata Home” dal menu del browser.');
  installButton.disabled = !window.__tankBowlInstallPrompt;
  installButton.addEventListener('click', async () => {
    const prompt = window.__tankBowlInstallPrompt;
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice.catch(() => null);
    installStatus.textContent = choice?.outcome === 'accepted'
      ? 'Installazione avviata.' : 'Installazione rimandata: puoi riprovare quando vuoi.';
    window.__tankBowlInstallPrompt = null;
    installButton.disabled = true;
  });
  const landingLink = el('a', 'button', 'Pagina iniziale: scarica o gioca online');
  landingLink.href = 'index.html?vetrina=1';
  pwaCard.append(installButton, installStatus, landingLink);
  root.append(renderTabs('Sezioni impostazioni', [
    { label: 'Squadra', content: form },
    { label: 'Salvataggio', content: saveCard },
    { label: 'App', content: pwaCard },
  ], 'management-tabs settings-tabs'));
}
