// A native install prompt is offered only after the browser declares this origin installable.
export function mountArchiveGuide(page) {
  const install = page.querySelector('[data-install]');
  const status = page.querySelector('[data-install-status]');
  const help = page.querySelector('[data-install-help]');
  const display = matchMedia('(display-mode: standalone)');
  let prompt = null;

  function installed() {
    return display.matches || navigator.standalone === true;
  }

  function updateInstall() {
    install.hidden = installed();
    if (installed()) status.textContent = 'You’re using the installed app.';
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    prompt = event;
    updateInstall();
  });
  window.addEventListener('appinstalled', () => {
    prompt = null;
    install.hidden = true;
    status.textContent = 'WRLD Archives is installed.';
  });
  display.addEventListener?.('change', updateInstall);
  install.addEventListener('click', async () => {
    const offer = prompt;
    if (!offer) {
      help.open = true;
      help.querySelector('summary').focus();
      return;
    }
    prompt = null;
    try {
      await offer.prompt();
      const choice = await offer.userChoice;
      status.textContent = choice.outcome === 'accepted' ? 'Installation requested.' : 'Installation canceled.';
    } catch {
      help.open = true;
      status.textContent = 'Use the steps below to install on this device.';
    }
  });
  updateInstall();

  page.addEventListener('click', event => {
    const action = event.target.closest('button[data-guide-action]');
    if (action) document.getElementById(action.dataset.guideAction)?.click();
  });
}
