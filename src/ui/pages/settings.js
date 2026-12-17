import { el } from '../components/team-badge.js';
import { LOGO_CHOICES } from '../../data/names.js';
import { userTeam, createCareer } from '../../state/game-state.js';
import { exportSave, importSave, clearSave } from '../../state/save-load.js';

export function renderSettings(root, ctx) {
  const team = userTeam(ctx.state);
  root.append(el('h2', null, 'Impostazioni'));
  const form = el('form', 'card controls');
  form.innerHTML = `
    <label>Nome squadra <input name="teamName" required maxlength="32"></label>
    <label>Colore principale <input name="color" type="color"></label>
    <label>Colore secondario <input name="accent" type="color"></label>
    <label>Logo <select name="logo"></select></label>
    <label>Tema
      <select name="theme">
        <option value="auto">Automatico (sistema)</option>
        <option value="light">Chiaro</option>
        <option value="dark">Scuro</option>
      </select>
    </label>
    <label class="check"><input type="checkbox" name="animations"> Animazioni punti</label>
    <button type="submit" class="button primary">Salva impostazioni</button>
    <p class="muted" role="status"></p>`;
  form.querySelector('[name=teamName]').value = team.name;
  form.querySelector('[name=color]').value = team.color;
  form.querySelector('[name=accent]').value = team.accent;
  const logoSelect = form.querySelector('[name=logo]');
  for (const logo of LOGO_CHOICES) {
    const option = el('option', null, logo);
    option.value = logo;
    logoSelect.append(option);
  }
  logoSelect.value = team.logo;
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
    ctx.state.settings.animations = data.get('animations') === 'on';
    ctx.save();
    form.querySelector('[role=status]').textContent = 'Impostazioni salvate.';
  });
  root.append(form);

  const saveCard = el('section', 'card controls');
  saveCard.append(el('h3', null, 'Salvataggio'));
  saveCard.append(el('p', 'muted', 'Salvataggio automatico su questo dispositivo. Esporta il file per backup o cambio telefono.'));
  const exportButton = el('button', 'button', 'Esporta salvataggio');
  exportButton.type = 'button';
  exportButton.addEventListener('click', () => {
    const blob = new Blob([exportSave(ctx.state)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'tank-bowl-salvataggio.json';
    link.click();
    URL.revokeObjectURL(link.href);
  });
  const importLabel = el('label', null, 'Importa salvataggio');
  const importInput = document.createElement('input');
  importInput.type = 'file';
  importInput.accept = 'application/json';
  importInput.addEventListener('change', async () => {
    try {
      ctx.replaceState(importSave(await importInput.files[0].text()));
      location.hash = '#/home';
    } catch {
      saveCard.append(el('p', 'error', 'File non valido: salvataggio non importato.'));
    }
  });
  importLabel.append(importInput);
  const resetButton = el('button', 'button danger', 'Nuova carriera (cancella salvataggio)');
  resetButton.type = 'button';
  resetButton.addEventListener('click', () => {
    clearSave();
    ctx.replaceState(createCareer({ seed: `carriera-${Date.now()}` }));
    location.hash = '#/home';
  });
  saveCard.append(exportButton, importLabel, resetButton);
  root.append(saveCard);
}
