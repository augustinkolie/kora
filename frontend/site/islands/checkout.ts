// Achat de PRO : envoie le formulaire rendu par la page à l'API, puis ouvre la page de paiement.
import { checkout } from '../lib/api';
import { errorMessage } from '../lib/errors';
import type { CheckoutData } from '../lib/islands';
import { EMAIL, find, islandData } from './dom';

const data = islandData<CheckoutData>();
const form = document.getElementById('checkout');

if (form instanceof HTMLFormElement) {
  const email = find<HTMLInputElement>(form, 'input[name="email"]');
  const accept = find<HTMLInputElement>(form, 'input[name="accept"]');
  const submit = find<HTMLButtonElement>(form, 'button[type="submit"]');
  const error = find<HTMLElement>(form, '[data-error]');
  const label = submit.textContent ?? '';
  let busy = false;

  const update = () => {
    submit.disabled = busy || !(EMAIL.test(email.value.trim()) && accept.checked);
  };
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    busy = true;
    update();
    submit.textContent = data.redirecting;
    error.hidden = true;
    checkout(email.value.trim(), data.lang)
      .then((paymentUrl) => window.location.assign(paymentUrl))
      .catch((cause: unknown) => {
        error.textContent = errorMessage(cause, data.messages);
        error.hidden = false;
        submit.textContent = label;
        busy = false;
        update();
      });
  });
}
