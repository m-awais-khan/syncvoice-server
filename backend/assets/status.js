(() => {
  const result = document.querySelector('.result');
  const title = document.getElementById('status-title');
  const description = document.getElementById('status-description');
  const lastChecked = document.getElementById('last-checked');
  const requestTime = document.getElementById('request-time');
  const checkAgain = document.getElementById('check-again');
  let checking = false;

  async function checkConnection() {
    if (checking) return;
    checking = true;
    checkAgain.disabled = true;
    checkAgain.textContent = 'Checking…';
    result.dataset.state = 'checking';
    title.textContent = 'Checking the server…';
    description.textContent = 'This page reached SyncVoice. Checking the app’s connection endpoint.';
    requestTime.textContent = '—';
    const started = performance.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch('/api/runtime', { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('The server did not return a successful response.');
      const identity = await response.json();
      if (identity.service !== 'syncvoice-broker' || identity.protocolVersion !== 1 ||
          identity.roomAccessVersion !== 1) {
        throw new Error('This address did not return the expected SyncVoice server.');
      }
      result.dataset.state = 'online';
      title.textContent = 'Server is responding';
      description.textContent = 'The SyncVoice connection endpoint replied successfully to this browser.';
      requestTime.textContent = `${Math.round(performance.now() - started)} ms`;
    } catch (error) {
      result.dataset.state = 'unavailable';
      title.textContent = 'Connection check failed';
      description.textContent = error.name === 'AbortError'
        ? 'No response within 15 seconds. The server or the connection may be unavailable. Try again.'
        : 'The connection endpoint could not be verified. Try again, or check the server dashboard and your connection.';
    } finally {
      clearTimeout(timeout);
      checking = false;
      lastChecked.textContent = new Date().toLocaleString();
      checkAgain.disabled = false;
      checkAgain.textContent = 'Check again';
    }
  }

  checkAgain.addEventListener('click', checkConnection);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) void checkConnection();
  });
  void checkConnection();
})();
