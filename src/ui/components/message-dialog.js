// Modali messaggio/conferma del gioco: sostituiscono alert/confirm
// nativi del browser, così testi e pulsanti restano coerenti con
// tema, palette e linguaggio di Tank Bowl anche sulla landing.
let dialog = null;
let titleNode = null;
let messageNode = null;
let cancelButton = null;
let confirmButton = null;
let active = null;
const queue = [];

function ensureDialog() {
  if (dialog?.isConnected) return dialog;
  dialog = document.createElement('dialog');
  dialog.className = 'message-dialog';
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'message-dialog-title');
  dialog.setAttribute('aria-describedby', 'message-dialog-text');
  dialog.innerHTML = `
    <div class="message-dialog-card">
      <p class="message-dialog-eyebrow" aria-hidden="true">🏆 Tank Bowl</p>
      <h2 id="message-dialog-title"></h2>
      <p id="message-dialog-text" class="message-dialog-text"></p>
      <div class="message-dialog-actions">
        <button type="button" class="button message-dialog-cancel"></button>
        <button type="button" class="button primary message-dialog-confirm"></button>
      </div>
    </div>`;
  titleNode = dialog.querySelector('#message-dialog-title');
  messageNode = dialog.querySelector('#message-dialog-text');
  cancelButton = dialog.querySelector('.message-dialog-cancel');
  confirmButton = dialog.querySelector('.message-dialog-confirm');
  cancelButton.addEventListener('click', () => finish(false));
  confirmButton.addEventListener('click', () => finish(true));
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) finish(false);
  });
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    finish(false);
  });
  document.body.append(dialog);
  return dialog;
}

function finish(result) {
  if (!active) return;
  const current = active;
  active = null;
  if (dialog.open) dialog.close();
  current.resolve(result);
  const opener = current.opener;
  if (opener?.isConnected && typeof opener.focus === 'function') opener.focus();
  const next = queue.shift();
  if (next) open(next);
}

function open(request) {
  ensureDialog();
  active = request;
  titleNode.textContent = request.title;
  messageNode.textContent = request.message;
  cancelButton.textContent = request.cancelLabel;
  cancelButton.hidden = !request.showCancel;
  confirmButton.textContent = request.confirmLabel;
  // danger decide solo il focus iniziale: la conferma resta primaria
  // e non diventa rossa, così i colori non sembrano invertiti.
  confirmButton.classList.remove('danger');
  confirmButton.classList.add('primary');
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  // Nelle azioni irreversibili il focus parte da Annulla: Invio o
  // spazio accidentali non devono confermare al posto dell'utente.
  (request.danger && request.showCancel ? cancelButton : confirmButton).focus();
}

function enqueue(request) {
  return new Promise((resolve) => {
    const item = { ...request, resolve };
    if (active) queue.push(item);
    else open(item);
  });
}

export function showConfirmDialog({
  title = 'Confermi?',
  message,
  confirmLabel = 'Conferma',
  cancelLabel = 'Annulla',
  danger = false,
  opener = document.activeElement,
} = {}) {
  return enqueue({
    title, message, confirmLabel, cancelLabel, danger, opener, showCancel: true,
  });
}

export function showMessageDialog({
  title = 'Tank Bowl',
  message,
  confirmLabel = 'OK',
  opener = document.activeElement,
} = {}) {
  return enqueue({
    title,
    message,
    confirmLabel,
    cancelLabel: 'Chiudi',
    danger: false,
    opener,
    showCancel: false,
  });
}
