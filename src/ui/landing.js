// Pagina iniziale riepilogativa (index.html, root del sito): installazione PWA,
// gioco online e recupero salvataggi. Stessa origine del gioco, così
// il salvataggio locale è lo stesso che il gioco ritrova all'apertura.
import { loadGameAsync, importSave, saveGameAsync, backupCurrentSaveAsync, hasCorruptSaveAsync, isCareerSetupComplete } from '../state/save-load.js';
import { showConfirmDialog } from './components/message-dialog.js';

const installButton = document.querySelector('#install-button');
const installStatus = document.querySelector('#install-status');
const saveStatus = document.querySelector('#save-status');
const playLink = document.querySelector('#play-link');
const importInput = document.querySelector('#import-input');
const importStatus = document.querySelector('#import-status');

const standalone = window.matchMedia('(display-mode: standalone)').matches
  || window.navigator.standalone === true;

// App installata: si entra dritti nel gioco (lo start_url del manifest
// è già gioco.html; questo copre le installazioni precedenti, che
// puntavano alla root). Dalle Impostazioni si può comunque rivedere la
// vetrina con ?vetrina=1.
if (standalone && !new URLSearchParams(location.search).has('vetrina')) {
  location.replace('gioco.html');
}

// Service worker: serve per installazione e offline, come nel gioco.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('service-worker.js').catch(() => {});
}

let installPrompt = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  installButton.disabled = false;
  installStatus.textContent = 'Installazione disponibile su questo browser.';
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  installButton.disabled = true;
  installStatus.textContent = 'Installato: trovi Tank Bowl tra le tue app, in una sua finestra.';
});

if (standalone) {
  installStatus.textContent = 'Stai già usando Tank Bowl installato, in una sua finestra.';
} else {
  // Se il browser non offre l'installazione entro pochi secondi, spiega
  // l'alternativa invece di lasciare un pulsante morto senza motivo.
  setTimeout(() => {
    if (!installPrompt) {
      installStatus.textContent = 'Questo browser non offre l’installazione diretta: '
        + 'con Chrome o Edge trovi l’icona di installazione nella barra degli indirizzi. '
        + 'Intanto puoi giocare online qui sotto.';
    }
  }, 2500);
}

installButton.addEventListener('click', async () => {
  if (!installPrompt) return;
  await installPrompt.prompt();
  const choice = await installPrompt.userChoice.catch(() => null);
  installStatus.textContent = choice?.outcome === 'accepted'
    ? 'Installazione avviata: tra poco Tank Bowl si apre in una sua finestra.'
    : 'Installazione rimandata: puoi riprovare quando vuoi, o giocare online.';
  installPrompt = null;
  installButton.disabled = true;
});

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
