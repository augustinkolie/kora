// Clé perdue : demande du code, vérification, affichage et copie de la nouvelle clé.
import { requestRecovery, verifyRecovery } from '../lib/api';
import { errorMessage } from '../lib/errors';
import type { RecoverData } from '../lib/islands';
import { EMAIL, find, islandData } from './dom';

const data = islandData<RecoverData>();
const form = document.getElementById('recover');

if (form instanceof HTMLFormElement) {
  const email = find<HTMLInputElement>(form, 'input[name="email"]');
  const code = find<HTMLInputElement>(form, 'input[name="code"]');
  const codeStep = find<HTMLElement>(form, '[data-step="code"]');
  const send = find<HTMLButtonElement>(form, '[data-action="send"]');
  const verify = find<HTMLButtonElement>(form, '[data-action="verify"]');
  const restart = find<HTMLButtonElement>(form, '[data-action="restart"]');
  const error = find<HTMLElement>(form, '[data-error]');
  const keyStep = find<HTMLElement>(document, '[data-step="key"]');
  const keyText = find<HTMLElement>(keyStep, '[data-key]');
  const copy = find<HTMLButtonElement>(keyStep, '[data-action="copy"]');
  let sent = false;
  let busy = false;

  const update = () => {
    email.readOnly = sent;
    codeStep.hidden = !sent;
    code.required = sent;
    send.hidden = sent;
    verify.hidden = !sent;
    restart.hidden = !sent;
    send.disabled = busy || !EMAIL.test(email.value.trim());
    verify.disabled = busy || !/^\d{6}$/.test(code.value.trim());
  };
  const run = (action: () => Promise<void>) => {
    busy = true;
    error.hidden = true;
    update();
    action()
      .catch((cause: unknown) => {
        error.textContent = errorMessage(cause, data.messages);
        error.hidden = false;
      })
      .finally(() => {
        busy = false;
        update();
      });
  };

  form.addEventListener('input', update);
  update();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!sent && !send.disabled) {
      run(() =>
        requestRecovery(email.value.trim()).then(() => {
          sent = true;
          code.value = '';
          // Le champ du code apparaît : le curseur y va directement.
          window.setTimeout(() => code.focus(), 0);
        }),
      );
    } else if (sent && !verify.disabled) {
      run(() =>
        verifyRecovery(email.value.trim(), code.value.trim()).then((key) => {
          keyText.textContent = key;
          form.hidden = true;
          keyStep.hidden = false;
          copy.focus();
        }),
      );
    }
  });

  restart.addEventListener('click', () => {
    sent = false;
    code.value = '';
    error.hidden = true;
    update();
    email.focus();
  });

  copy.addEventListener('click', () => {
    navigator.clipboard
      .writeText(keyText.textContent ?? '')
      .then(() => {
        copy.textContent = data.copied;
      })
      .catch(() => undefined);
  });
}
