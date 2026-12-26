// Installazione app (PWA) e gioco offline, condiviso da landing e gioco.
// Il prompt del browser è monouso e non sopravvive alla navigazione tra
// documenti: ogni pagina cattura il suo e degrada sempre a istruzioni
// per piattaforma, mai a un pulsante morto.
let deferredPrompt = null;
const listeners = new Set();

// Brave su Android non crea una vera app (WebAPK come Chrome) ma solo
// una scorciatoia nella schermata Home: l'offline non è garantito e va
// detto prima, non scoperto in modalità aereo. Brave si riconosce solo
// da navigator.brave.isBrave() (lo user agent è quello di Chrome).
export const BRAVE_ANDROID_WARNING = 'Su Brave Android l’installazione crea '
  + 'una scorciatoia e l’offline non è garantito. Per giocare senza '
  + 'connessione apri Tank Bowl in Chrome e scegli Installa app.';

let braveBrowser = false;

export function isBraveAndroid() {
  return braveBrowser && /Android/.test(navigator.userAgent);
}

function notify() {
  for (const listener of listeners) listener();
}

navigator.brave?.isBrave?.()
  .then((isBrave) => {
    if (isBrave && !braveBrowser) {
      braveBrowser = true;
      notify();
    }
  })
  .catch(() => {});

export function isStandaloneApp() {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true;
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
  if (isBraveAndroid()) return BRAVE_ANDROID_WARNING;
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

// Chiede al service worker se la precache è completa davvero: risponde
// lui, che conosce l'elenco dei file, contando quanti sono in cache.
// Ritorna { ready, cached, total } oppure null se non verificabile.
export async function offlineReadyStatus() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => { setTimeout(() => resolve(null), 15000); }),
    ]);
    const worker = registration?.active ?? navigator.serviceWorker.controller;
    if (!worker) return null;
    return await new Promise((resolve) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => resolve(null), 5000);
      channel.port1.onmessage = (event) => {
        clearTimeout(timer);
        resolve(event.data ?? null);
      };
      worker.postMessage({ type: 'tank-bowl-offline-status' }, [channel.port2]);
    });
  } catch {
    return null;
  }
}

// Mostra "Offline pronto" solo a precache verificata completa; finché
// manca qualcosa dice quanti file mancano, così si sa che conviene
// restare connessi. Riprova per un po' (prima visita: la precache si
// sta ancora scaricando) e si ferma quando è pronto o la pagina cambia.
function watchOfflineStatus(element) {
  if (!element) return () => {};
  let stopped = false;
  let timer = null;
  const render = async (attempt) => {
    if (stopped) return;
    const status = await offlineReadyStatus();
    if (stopped) return;
    if (status?.ready) {
      element.textContent = '✅ Offline pronto in questo browser: '
        + 'il gioco è scaricato e si apre anche senza connessione.';
      element.classList.add('is-ready');
      return;
    }
    element.classList.remove('is-ready');
    element.textContent = status
      ? `⏳ Offline non ancora pronto (${status.cached}/${status.total} file scaricati): resta connesso qualche secondo.`
      : '⏳ Preparo l’offline: resta connesso qualche secondo.';
    if (attempt < 15) {
      timer = setTimeout(() => render(attempt + 1), 2000);
    } else if (status) {
      element.textContent = `⚠️ Offline non completo (${status.cached}/${status.total} file): ricarica la pagina da connesso per completare il download.`;
    }
  };
  render(0);
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}

// Collega un pulsante Installa, un elemento di stato e (opzionale) un
// elemento per lo stato offline. Ritorna una funzione per scollegare
// (pagine del gioco ri-renderizzate).
export function setupInstallButton(button, status, offlineStatus) {
  if (!button) return () => {};
  let offlineElement = offlineStatus ?? null;
  if (!offlineElement && status?.parentNode) {
    offlineElement = document.createElement('p');
    offlineElement.className = 'muted offline-status';
    offlineElement.setAttribute('role', 'status');
    status.after(offlineElement);
  }
  const stopWatchingOffline = watchOfflineStatus(offlineElement);
  const render = () => {
    if (isStandaloneApp()) {
      button.textContent = 'App già installata';
      button.disabled = true;
      if (status) status.textContent = 'Stai usando l’app installata: funziona anche senza connessione.';
    } else if (isBraveAndroid()) {
      // Niente promesse: su Brave è una scorciatoia, l'offline vero
      // passa da Chrome. Il pulsante resta per chi la vuole comunque.
      button.textContent = 'Crea scorciatoia';
      button.disabled = false;
      if (status) status.textContent = `⚠️ ${BRAVE_ANDROID_WARNING}`;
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
      if (status) {
        status.textContent = isBraveAndroid()
          ? `⚠️ ${BRAVE_ANDROID_WARNING}`
          : installInstructions();
      }
      return;
    }
    const prompt = deferredPrompt;
    deferredPrompt = null;
    await prompt.prompt();
    const choice = await prompt.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') {
      // Niente render(): riscriverebbe lo stato appena mostrato.
      button.disabled = true;
      if (status) {
        status.textContent = isBraveAndroid()
          ? `Scorciatoia creata. ⚠️ ${BRAVE_ANDROID_WARNING}`
          : 'Installazione avviata: trovi Tank Bowl tra le tue app.';
      }
      return;
    }
    render();
  };
  button.addEventListener('click', onClick);
  listeners.add(render);
  render();
  return () => {
    button.removeEventListener('click', onClick);
    listeners.delete(render);
    stopWatchingOffline();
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
