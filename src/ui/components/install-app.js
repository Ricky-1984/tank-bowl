// Installazione app (PWA) e gioco offline, condiviso da landing e gioco.
// Il prompt del browser è monouso e non sopravvive alla navigazione tra
// documenti: ogni pagina cattura il suo e degrada sempre a istruzioni
// per piattaforma, mai a un pulsante morto.
let deferredPrompt = null;
const listeners = new Set();

export function isStandaloneApp() {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true;
}

function notify() {
  for (const listener of listeners) listener();
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredPrompt = event;
  notify();
});
window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  navigator.storage?.persist?.().catch(() => {});
  notify();
});

export function installInstructions() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) {
    return 'Su iPhone/iPad: apri questa pagina in Safari, tocca Condividi '
      + 'e poi “Aggiungi a schermata Home”. Installa prima di iniziare '
      + 'la carriera, oppure esporta il backup: l’app potrebbe non '
      + 'vedere il salvataggio di Safari.';
  }
  if (/Android/.test(ua)) {
    return 'Su Android: menu ⋮ del browser → “Installa app” '
      + '(o “Aggiungi a schermata Home”).';
  }
  return 'Su computer: icona di installazione nella barra degli indirizzi '
    + 'di Chrome/Edge, oppure menu del browser → “Installa Tank Bowl”.';
}

// Collega un pulsante Installa e un elemento di stato. Ritorna una
// funzione per scollegare (pagine del gioco ri-renderizzate).
export function setupInstallButton(button, status) {
  if (!button) return () => {};
  const render = () => {
    if (isStandaloneApp()) {
      button.textContent = 'App già installata';
      button.disabled = true;
      if (status) status.textContent = 'Stai usando l’app installata: funziona anche senza connessione.';
    } else if (deferredPrompt) {
      button.textContent = 'Installa Tank Bowl';
      button.disabled = false;
      if (status) status.textContent = 'Un tocco e l’app si scarica sul dispositivo: poi giochi anche offline.';
    } else {
      button.textContent = 'Scarica e installa';
      button.disabled = false;
      if (status) status.textContent = installInstructions();
    }
  };
  const onClick = async () => {
    if (isStandaloneApp()) return;
    if (!deferredPrompt) {
      if (status) status.textContent = installInstructions();
      return;
    }
    const prompt = deferredPrompt;
    deferredPrompt = null;
    await prompt.prompt();
    const choice = await prompt.userChoice.catch(() => null);
    if (status) {
      status.textContent = choice?.outcome === 'accepted'
        ? 'Installazione avviata: trovi Tank Bowl tra le tue app.'
        : installInstructions();
    }
    render();
  };
  button.addEventListener('click', onClick);
  listeners.add(render);
  render();
  return () => {
    button.removeEventListener('click', onClick);
    listeners.delete(render);
  };
}

function showUpdateToast() {
  if (document.querySelector('.install-update-toast')) return;
  const toast = document.createElement('div');
  toast.className = 'install-update-toast';
  toast.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = 'Nuova versione di Tank Bowl disponibile.';
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.className = 'button primary';
  reload.textContent = 'Ricarica';
  reload.addEventListener('click', () => location.reload());
  const later = document.createElement('button');
  later.type = 'button';
  later.className = 'button';
  later.textContent = 'Più tardi';
  later.addEventListener('click', () => toast.remove());
  toast.append(text, reload, later);
  document.body.append(toast);
}

// Registra il service worker (precache completa: gioco offline dopo la
// prima visita) e avvisa quando una nuova versione è pronta, senza
// ricaricare mai da solo a partita in corso.
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register('service-worker.js').then((registration) => {
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateToast();
          }
        });
      });
    }).catch(() => {});
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
  if (isStandaloneApp()) navigator.storage?.persist?.().catch(() => {});
}
