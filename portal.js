(function () {
  const demoOffers = [
    ['Mini Games - iOS - US - LV15', 'AdsWedMedia', '15 completions', '1.4k pts'],
    ['Pogo - iOS, US, CPE', 'AdsWedMedia', '9 completions', '1.9k pts'],
    ['Magic Tiles 3', 'Upwall', '8 completions', '1k pts'],
    ['Cash Advance & Credit - US', 'AdsWedMedia', '6 completions', '875 pts'],
    ['Pampers Registration', 'Gemiad', '6 completions', '216 pts'],
    ['My Lines Calendar', 'Gemiad', '5 completions', '252 pts'],
    ['Emily: AI Girlfriend Chat', 'Gemiad', '5 completions', '360 pts'],
    ['Tiles Hop - iOS - US', 'AdsWedMedia', '5 completions', '495 pts'],
    ['US Nielsen: Install', 'AdsWedMedia', '5 completions', '775 pts'],
  ];
  const demoRecent = [
    ['Revtoo Surveys', 'Revtoo', '$0.91'],
    ['Cash Advance & Credit - US', 'AdsWedMedia', '$0.88'],
    ['Mini Games - iOS - US - LV15', 'AdsWedMedia', '$1.44'],
    ['Pogo - iOS, US, CPE', 'AdsWedMedia', '$1.93'],
  ];
  const demoWalls = [
    ['AdGate Rewards', 'Games, app installs, surveys, and special promotions updated every day.', 'Fast tracking', 'Popular', ''],
    ['BitLabs Surveys', 'Answer short surveys matched to your profile and receive points quickly.', 'Survey rewards', 'Verified', 'green'],
    ['OfferToro', 'Discover app trials, shopping tasks, and high value limited time offers.', 'High rewards', 'New', 'orange'],
  ];

  const escape = (value) =>
    String(value ?? '').replace(
      /[&<>'"]/g,
      (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]),
    );

  const toast = (message) => {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => el.classList.remove('show'), 2400);
  };

  function basePrefix() {
    let segments = location.pathname.split('/').filter(Boolean);
    if (segments[0] === 'bein-cash') segments = segments.slice(1);
    if (segments.length && /\.[a-z0-9]+$/i.test(segments[segments.length - 1])) segments.pop();
    return '../'.repeat(segments.length);
  }

  function nav(active) {
    const base = basePrefix();
    const item = (key, href, icon, label) =>
      `<a class="${active === key ? 'active' : ''}" href="${base}${href}"><span class="nav-icon">${icon}</span><b>${label}</b></a>`;
    return (
      '<nav class="bottom-nav" aria-label="Dashboard navigation">' +
      item('overview', 'dashboard.html', '⌂', 'Overview') +
      item('earning', 'earn/offerwalls/', '▣', 'Offer walls') +
      item('withdraw', 'cashout/', '$', 'Withdraw') +
      item('rewards', 'rewards/', '✓', 'Completed offers') +
      item('referrals', 'referrals/', '↗', 'Referrals') +
      '</nav>'
    );
  }

  const isLive = () => document.documentElement.dataset.mode === 'live';

  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-demo]');
    if (link) {
      event.preventDefault();
      if (isLive()) {
        toast(link.dataset.liveMessage || 'This control is not available yet.');
      } else {
        toast(link.dataset.demo);
      }
      return;
    }
    const logout = event.target.closest('[data-logout]');
    if (logout) {
      event.preventDefault();
      if (window.BC) window.BC.logout();
    }
  });

  document.addEventListener('submit', (event) => {
    if (isLive()) return;
    if (event.target.matches('[data-demo-form]')) {
      event.preventDefault();
      toast(event.target.dataset.demoForm || 'Saved successfully');
      if (event.target.dataset.demoRedirect) {
        location.href = basePrefix() + event.target.dataset.demoRedirect;
      } else {
        event.target.reset();
      }
    }
  });

  function bindCopy(root = document) {
    root.querySelectorAll('[data-copy]').forEach((button) => {
      if (button.dataset.copyBound) return;
      button.dataset.copyBound = '1';
      button.addEventListener('click', async () => {
        const text = button.dataset.copy;
        if (!text) return;
        try {
          await navigator.clipboard.writeText(text);
          toast('Copied to clipboard');
        } catch {
          toast('Copy failed. Select the text manually.');
        }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', () => bindCopy());

  window.BeInCash = { offers: demoOffers, recent: demoRecent, walls: demoWalls, escape, toast, nav, basePrefix, bindCopy };
})();
