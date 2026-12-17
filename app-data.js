(function () {
  const KEY = 'bein-cash-demo-state-v1';
  const topOffers = [
    { title: 'Mini Games - iOS - US - LV15', provider: 'AdsWedMedia', completions: 15, points: '1.4k' },
    { title: 'Pogo - iOS, US, CPE', provider: 'AdsWedMedia', completions: 9, points: '1.9k' },
    { title: 'Magic Tiles 3', provider: 'Upwall', completions: 8, points: '1k' },
    { title: 'Cash Advance & Credit - US', provider: 'AdsWedMedia', completions: 6, points: '875' },
    { title: 'Pampers Registration', provider: 'Gemiad', completions: 6, points: '216' },
    { title: 'My Lines Calendar', provider: 'Gemiad', completions: 5, points: '252' },
    { title: 'Emily: AI Girlfriend Chat', provider: 'Gemiad', completions: 5, points: '360' },
    { title: 'Tiles Hop - iOS - US', provider: 'AdsWedMedia', completions: 5, points: '495' },
    { title: 'US Nielsen: Install', provider: 'AdsWedMedia', completions: 5, points: '775' },
    { title: 'Magic Tiles 3', provider: 'Upwall', completions: 3, points: '1.4k' }
  ];
  const recentOffers = [
    ['Revtoo Surveys', 'Revtoo', '$0.91', 'OM'], ['Cash Advance & Credit - US', 'AdsWedMedia', '$0.88', 'TW'],
    ['Cash Advance & Credit - US', 'AdsWedMedia', '$0.88', 'م'], ['Mini Games - iOS - US - LV15', 'AdsWedMedia', '$1.44', 'AV'],
    ['Pogo - iOS, US, CPE', 'AdsWedMedia', '$1.93', 'EC'], ['Mechangelion - Robot Fighting', 'Gemiad', '$0.30', 'M']
  ].map(([title, provider, amount, initial]) => ({ title, provider, amount, initial, date: 'Dec 17, 2026' }));
  function esc(value) { return String(value ?? '').replace(/[&<>'"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[c])); }
  window.BeinCash = { KEY, seed: { topOffers, recentOffers }, esc };
})();
