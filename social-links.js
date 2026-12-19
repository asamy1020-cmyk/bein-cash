/* Locally rendered brand icons; destinations come only from validated server settings. */
(async () => {
  const BC = window.BC;
  await BC.S.ready;
  const target = document.getElementById('social-links');
  if (!target) return;
  const icons = {
    facebook: ['Facebook', '<path d="M14 21v-8h3l.5-4H14V7c0-1 .3-2 2-2h2V1.5C17 1.2 16 1 15 1c-3 0-5 2-5 5v3H7v4h3v8z"/>'],
    telegram: ['Telegram', '<path d="M22 3 18.5 21l-6-4.7-3 3 .5-5L19 6 7.4 12.8 2 11c-1-.3-1-1 .2-1.5L21 2c1-.4 1.3 0 1 1z"/>'],
    youtube: ['YouTube', '<path d="M22.5 7s-.2-2-1-2.8C20.5 3.2 19.5 3.2 19 3.1 16 3 12 3 12 3s-4 0-7 .1c-.5.1-1.5.1-2.5 1.1C1.7 5 1.5 7 1.5 7S1.2 9.3 1.2 11.5v1C1.2 14.7 1.5 17 1.5 17s.2 2 1 2.8c1 1 2.3 1 2.9 1.1C7.5 21 12 21 12 21s4 0 7-.2c.5 0 1.5 0 2.5-1 .8-.8 1-2.8 1-2.8s.3-2.3.3-4.5v-1C22.8 9.3 22.5 7 22.5 7ZM10 16V8l6 4z"/>'],
    whatsapp: ['WhatsApp', '<path d="M12 1a11 11 0 0 0-9.5 16.5L1 23l5.7-1.5A11 11 0 1 0 12 1Zm0 2a9 9 0 1 1-4.7 16.7l-.4-.2-3.1.8.8-3-.3-.5A9 9 0 0 1 12 3Zm-4 4c-.4 0-.8.2-1 .5-.7.8-1 1.6-.5 3 1 2.8 3 4.8 6 6 .9.4 2 .7 2.7.4.8-.3 1.7-1 1.8-1.8l.1-.8-2.5-1.2c-.3-.1-.5 0-.7.2l-.8 1c-.2.2-.4.2-.7.1a8 8 0 0 1-4-3.6c-.2-.3-.1-.5.1-.7l.6-.7c.2-.2.2-.4.1-.6L8.2 7H8z"/>'],
  };
  try {
    const result = BC.isLive() ? await BC.api('/social-links') : { links: [] };
    target.replaceChildren();
    for (const item of result.links || []) {
      if (!icons[item.key]) continue;
      const url = new URL(item.url);
      if (url.protocol !== 'https:') continue;
      const [name, path] = icons[item.key];
      const link = document.createElement('a');
      link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.className = 'social-icon social-' + item.key;
      link.setAttribute('aria-label', name); link.title = name; link.setAttribute('translate', 'no');
      link.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${path}</svg><span>${name}</span>`;
      target.appendChild(link);
    }
    if (!target.children.length) target.innerHTML = '<p class="loading">Social links will appear here when added by the team.</p>';
  } catch { target.innerHTML = '<p class="loading">Could not load social links.</p>'; }
})();
