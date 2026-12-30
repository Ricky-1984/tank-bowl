// Pagina iniziale riepilogativa (index.html, root del sito): gioco
// online oppure app installabile per giocare offline, con recupero salvataggi. Stessa origine del gioco, così
// il salvataggio locale è lo stesso che il gioco ritrova all'apertura.
import { loadGameAsync, importSave, saveGameAsync, backupCurrentSaveAsync, hasCorruptSaveAsync, isCareerSetupComplete } from '../state/save-load.js';
import { showConfirmDialog } from './components/message-dialog.js';
import { registerServiceWorker, setupInstallButton } from './components/install-app.js';
import { loadLanguage, saveLanguage, startLanguageObserver } from './i18n.js';

const saveStatus = document.querySelector('#save-status');
const playLink = document.querySelector('#play-link');
const importInput = document.querySelector('#import-input');
const importStatus = document.querySelector('#import-status');

// Prima visita = precache scaricata: da qui in poi anche offline.
const languageSelect = document.querySelector('#language-select');
if (languageSelect) {
  languageSelect.value = loadLanguage();
  languageSelect.addEventListener('change', () => {
    saveLanguage(languageSelect.value);
    try {
      const settings = JSON.parse(localStorage.getItem('tank-bowl-settings-v2') || '{}');
      settings.language = languageSelect.value;
      localStorage.setItem('tank-bowl-settings-v2', JSON.stringify(settings));
    } catch { /* mirror non aggiornato: resta la preferenza lingua */ }
    startLanguageObserver(languageSelect.value);
  });
}
startLanguageObserver(loadLanguage());
registerServiceWorker();
setupInstallButton(document.querySelector('#install-button'), document.querySelector('#install-status'), document.querySelector('#offline-status'));

const standalone = window.matchMedia('(display-mode: standalone)').matches
  || window.navigator.standalone === true;

// App installata: si entra dritti nel gioco (lo start_url del manifest
// è già gioco.html; questo copre le installazioni precedenti, che
// puntavano alla root). Dalle Impostazioni si può comunque rivedere la
// vetrina con ?vetrina=1.
if (standalone && !new URLSearchParams(location.search).has('vetrina')) {
  location.replace('gioco.html');
}

// Salvataggio già presente su questo dispositivo: lo si annuncia e il
// pulsante diventa "Continua la carriera", così il recupero è esplicito.
function describeSave(state) {
  const team = state.teams?.find((entry) => entry.id === state.userTeamId);
  const name = team?.name ?? 'la tua squadra';
  const record = team ? `${team.wins ?? 0}-${team.losses ?? 0}${team.ties ? `-${team.ties}` : ''}` : '';
  const phase = state.phase === 'regular'
    ? `settimana ${state.week}`
    : 'fase finale / offseason';
  return `Carriera trovata su questo dispositivo: ${name}, stagione ${state.season}, ${phase}${record ? `, record ${record}` : ''}.`;
}

const loaded = await loadGameAsync();
const existing = isCareerSetupComplete(loaded) ? loaded : null;
if (existing) {
  saveStatus.textContent = describeSave(existing);
  playLink.textContent = 'Continua la carriera';
  playLink.href = 'gioco.html';
} else if (await hasCorruptSaveAsync()) {
  playLink.href = 'gioco.html?nuova-carriera=1';
  saveStatus.textContent = 'Attenzione: su questo dispositivo c’è un salvataggio '
    + 'illeggibile, conservato a parte e non sovrascritto. Recupera un file di '
    + 'backup qui sotto, oppure entra nel gioco per iniziare una nuova carriera.';
} else {
  playLink.href = 'gioco.html?nuova-carriera=1';
  saveStatus.textContent = 'Nessuna carriera su questo dispositivo: Gioca online '
    + 'apre la maschera per scegliere nome, logo e colori; la posizione nella lega viene assegnata a caso all’avvio e resta fissa per tutta la carriera. '
    + 'Hai un file di backup? Recuperalo qui sotto.';
}

// Recupero da file di backup: validato come nel gioco, poi si entra.
importInput.addEventListener('change', async () => {
  const file = importInput.files?.[0];
  if (!file) return;
  try {
    const state = importSave(await file.text());
    if (existing && !await showConfirmDialog({
      title: 'Importare il salvataggio?',
      message: 'Importare questo salvataggio sostituisce la carriera presente '
        + 'su questo dispositivo. Ne conservo comunque una copia di sicurezza.',
      confirmLabel: 'Importa e sostituisci',
      danger: true,
      opener: importInput,
    })) {
      importStatus.textContent = 'Importazione annullata: carriera attuale intatta.';
      importInput.value = '';
      return;
    }
    await backupCurrentSaveAsync();
    await saveGameAsync(state);
    importStatus.textContent = 'Salvataggio recuperato: apro il gioco…';
    location.href = 'gioco.html';
  } catch {
    importStatus.textContent = 'File non valido: salvataggio non importato. '
      + 'Serve il file di backup esportato da Tank Bowl.';
    importInput.value = '';
  }
});
