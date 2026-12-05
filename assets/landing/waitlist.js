const waitlistForm = document.querySelector('.waitlist-form');
const offerInput = document.getElementById('waitlist-offer');
const emailInput = document.getElementById('waitlist-email');
const waitlistStatus = document.getElementById('waitlist-status');
const submitButton = waitlistForm.querySelector('button');

document.querySelectorAll('a[href="#liste-attente"]').forEach(link => {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.dataset.offer) offerInput.value = link.dataset.offer;
    emailInput.focus({ preventScroll: true });
  });
});

waitlistForm.addEventListener('submit', async event => {
  event.preventDefault();
  submitButton.disabled = true;
  waitlistStatus.hidden = true;
  try {
    const response = await fetch(waitlistForm.action, {
      method: 'POST',
      body: new URLSearchParams(new FormData(waitlistForm)),
      headers: { Accept: 'application/json' }
    });
    const result = await response.json();
    waitlistStatus.textContent = result.message;
    if (response.ok) waitlistForm.reset();
  } catch {
    waitlistStatus.textContent = 'L’inscription a échoué. Réessayez dans un instant.';
  } finally {
    waitlistStatus.hidden = false;
    submitButton.disabled = false;
  }
});
