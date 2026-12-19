/* Account-grouped payout reconciliation, private member details, and site settings. */
(async () => {
  const BC = window.BC;
  await BC.S.ready;
  if (!BC.isLive() || !BC.S.user || BC.S.user.role !== 'admin') return;
  const $ = (id) => document.getElementById(id);
  const e = BC.escape;
  const t = (text) => window.BC_I18N?.t(text) || text;
  const labels = { facebook: 'Facebook', telegram: 'Telegram', youtube: 'YouTube', whatsapp: 'WhatsApp' };
  const card = document.createElement('section');
  card.className = 'card feature-card';
  card.innerHTML = `<div class="card-head"><h2>Search payout accounts</h2></div>
    <form id="account-search" class="feature-search">
      <input class="select-inline" id="account-query" placeholder="Search payout email, wallet, or bank account" aria-label="Search payout account">
      <select class="select-inline" id="account-method" aria-label="Payment method"><option value="">All methods</option></select>
      <button class="btn soft" type="submit">Search</button>
    </form>
    <p class="mini-note">Requests are grouped by the exact payout account and payment method, including different members using the same destination.</p>
    <div class="table-wrap"><table class="table"><thead><tr><th>METHOD</th><th>ACCOUNT</th><th>REQUESTS</th><th>UNPAID</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody id="account-groups"></tbody></table></div>
    <button class="btn soft" type="button" id="account-more" hidden>Load more</button>`;
  $('tab-withdrawals').prepend(card);

  const socials = document.createElement('section');
  socials.className = 'card feature-card';
  socials.innerHTML = `<div class="card-head"><h2>Social media links</h2></div>
    <p>These icons appear in the second dashboard panel. Only enabled links are shown.</p>
    <form class="form" id="social-settings">${Object.keys(labels).map((key) => `<div class="social-setting">
      <div class="field"><label for="social-${key}" translate="no">${labels[key]}</label><input id="social-${key}" type="url" placeholder="https://" maxlength="2048"></div>
      <label class="payout-apply"><input type="checkbox" id="social-${key}-enabled"> Enabled</label></div>`).join('')}
      <button class="btn" type="submit">Save social links</button></form>`;
  $('tab-tickets').prepend(socials);

  const security = document.createElement('section');
  security.className = 'card feature-card';
  security.innerHTML = `<div class="card-head"><h2>VPN and IP risk protection</h2><span class="status" id="ip-key-status"></span></div>
    <p id="ip-key-note"></p><form class="form" id="ip-settings">
      <label class="payout-apply"><input type="checkbox" id="ip-enabled"> Enable IPQualityScore checks</label>
      <label class="payout-apply"><input type="checkbox" id="ip-block-vpn" checked> Block VPN, proxy, and Tor</label>
      <div class="field"><label for="ip-threshold">Suspend when risk score is greater than</label><input id="ip-threshold" type="number" min="0" max="100" step="1" value="20" required></div>
      <p>Scores run from 0 to 100. Higher means riskier. Failed checks pause access without suspending the account. Administrators are exempt to preserve recovery access.</p>
      <button class="btn" type="submit">Save IP security settings</button></form>`;
  $('tab-users').prepend(security);

  const dialog = document.createElement('dialog');
  dialog.className = 'admin-detail-dialog';
  dialog.setAttribute('aria-labelledby', 'detail-title');
  dialog.innerHTML = `<div class="card-head"><h2 id="detail-title"></h2><button type="button" class="btn soft sm" id="detail-close">Close</button></div><div id="detail-content"></div>`;
  document.body.appendChild(dialog);
  $('detail-close').addEventListener('click', () => dialog.close());
  let activeDetail = null;
  let detailRequest = 0;
  const showDialog = (title) => {
    $('detail-title').textContent = title;
    $('detail-content').innerHTML = '<p class="loading">Loading…</p>';
    if (!dialog.open) dialog.showModal();
  };
  const detailError = (error) => {
    let message = $('detail-content').querySelector('[data-detail-error]');
    if (!message) {
      message = document.createElement('p');
      message.className = 'form-error'; message.dataset.detailError = ''; message.setAttribute('role', 'alert');
      $('detail-content').prepend(message);
    }
    message.textContent = error.message || t('Action failed');
  };

  let groups = [];
  let groupOffset = 0;
  let groupBusy = false;
  const loadGroups = async (reset = true) => {
    if (groupBusy) return;
    groupBusy = true;
    $('account-more').disabled = true;
    try {
      const offset = reset ? 0 : groupOffset;
      const query = new URLSearchParams({ q: $('account-query').value.trim(), method: $('account-method').value, offset });
      const result = await BC.api('/admin/payout-accounts?' + query);
      groups = reset ? result.accounts : groups.concat(result.accounts);
      groupOffset = offset + result.accounts.length;
      $('account-groups').innerHTML = groups.length ? groups.map((item, index) => `<tr>
        <td translate="no">${e(item.method)}</td><td class="mono">${e(item.account)}</td>
        <td>${item.requestCount}</td><td>${item.unpaidCount}</td><td class="strong">${e(BC.money(item.unpaidCents))}</td>
        <td><button type="button" class="btn soft sm" data-payout-group="${index}">Review account</button></td></tr>`).join('')
        : BC.emptyRow(6, 'No matching payout accounts.');
      $('account-more').hidden = !result.hasMore;
    } catch (error) { BC.toast(error.message); }
    finally { groupBusy = false; $('account-more').disabled = false; }
  };
  $('account-search').addEventListener('submit', (event) => { event.preventDefault(); loadGroups(); });
  $('account-more').addEventListener('click', () => loadGroups(false));
  $('account-groups').addEventListener('click', (event) => {
    const button = event.target.closest('[data-payout-group]');
    if (button) openAccount(groups[Number(button.dataset.payoutGroup)]);
  });

  const renderAccount = () => {
    const detail = activeDetail;
    const { eligible } = detail;
    $('detail-content').innerHTML = `<div class="notice"><b translate="no">${e(detail.method)}</b><div class="mono">${e(detail.account)}</div></div>
      <div class="batch-total"><span>Unpaid requests</span><strong>${eligible.count}</strong><span>Total to transfer</span><strong>${e(BC.money(eligible.totalCents))}</strong></div>
      <p class="mini-note">Send one transfer using your payment provider, then confirm it here. This action records payment; it does not send money automatically.</p>
      ${eligible.remainingCount ? '<p class="notice">Maximum 1000 requests per batch. Remaining requests can be processed in another batch.</p>' : ''}
      ${eligible.count ? `<form class="form" id="batch-paid-form">
        <div class="field"><label for="batch-reference">Transfer reference</label><input id="batch-reference" required minlength="3" maxlength="200" autocomplete="off"></div>
        <label class="payout-apply"><input id="batch-confirmed" type="checkbox" required> I have sent the combined transfer to this exact account.</label>
        <button class="btn green" type="submit">Approve and mark this batch paid</button></form>` : '<p class="notice">No unpaid requests for this account.</p>'}
      <h3>All account withdrawals</h3><div class="table-wrap"><table class="table"><thead><tr><th>ID</th><th>MEMBER</th><th>AMOUNT</th><th>STATUS</th><th>DATE</th></tr></thead>
      <tbody>${detail.withdrawals.map((row) => `<tr><td>#${row.id}</td><td translate="no">${e(row.user)}<br>${e(row.email)}</td><td>${e(row.amount)}</td><td>${BC.statusPill(row.status)}</td><td>${e(BC.fmtDateTime(row.date))}</td></tr>`).join('') || BC.emptyRow(5, 'No payout requests yet.')}</tbody></table></div>
      ${detail.hasMore ? '<button class="btn soft" type="button" id="account-detail-more">Load more</button>' : ''}`;
    $('batch-paid-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!form.reportValidity()) return;
      const button = form.querySelector('button');
      BC.setLoading(button, true, 'Saving…');
      try {
        await BC.api('/admin/payout-batches/paid', { method: 'POST', body: {
          ids: eligible.ids, method: detail.method, account: detail.account, totalCents: eligible.totalCents,
          transferReference: $('batch-reference').value.trim(), confirmed: $('batch-confirmed').checked,
        } });
        BC.toast('Combined payment recorded');
        document.dispatchEvent(new Event('bc:adminrefresh'));
        await loadGroups();
        await openAccount(detail);
      } catch (error) { detailError(error); }
      finally { BC.setLoading(button, false); }
    });
    $('account-detail-more')?.addEventListener('click', async (event) => {
      event.currentTarget.disabled = true;
      try {
        const result = await BC.api('/admin/payout-account?' + new URLSearchParams({ method: detail.method, account: detail.account, offset: detail.withdrawals.length }));
        if (activeDetail !== detail) return;
        detail.withdrawals.push(...result.withdrawals);
        detail.hasMore = result.hasMore;
        renderAccount();
      } catch (error) { detailError(error); event.currentTarget.disabled = false; }
    });
  };
  const openAccount = async (item) => {
    const request = ++detailRequest;
    activeDetail = null;
    showDialog('Payout account review');
    try {
      const result = await BC.api('/admin/payout-account?' + new URLSearchParams({ method: item.method, account: item.account }));
      if (request !== detailRequest) return;
      activeDetail = result;
      renderAccount();
    } catch (error) { $('detail-content').textContent = error.message; }
  };

  const renderMember = () => {
    const detail = activeDetail;
    const blockReason = detail.security.block_reason;
    $('detail-content').innerHTML = `<h3 translate="no">${e(detail.user.name)}</h3><p translate="no">${e(detail.user.email)}</p>
      <div class="notice"><span>Registration IP</span>: <b class="mono">${e(detail.security.registration_ip || t('Not recorded for older accounts'))}</b>
      ${blockReason ? `<p>${e(t(blockReason === 'high_ip_risk' ? 'High IP risk' : 'VPN, proxy, or Tor detected'))}</p>` : ''}</div>
      <h3>IP history and risk</h3><div class="table-wrap"><table class="table"><thead><tr><th>IP</th><th>RISK</th><th>VPN / PROXY / TOR</th><th>LAST SEEN</th><th>CHECKED</th></tr></thead><tbody>
      ${detail.ips.map((row) => `<tr><td class="mono">${e(row.ip)}</td><td>${row.risk_score == null ? t('Not checked') : e(row.risk_score + '/100')}</td>
        <td>${row.checked_at ? e([row.vpn ? 'VPN' : '', row.proxy ? 'Proxy' : '', row.tor ? 'Tor' : ''].filter(Boolean).join(', ') || t('No')) : t('Not checked')}</td>
        <td>${e(BC.fmtDateTime(row.last_seen))}</td><td>${row.checked_at ? e(BC.fmtDateTime(row.checked_at)) : '—'}</td></tr>`).join('') || BC.emptyRow(5, 'No IP history recorded yet.')}</tbody></table></div>
      <h3>Member offers</h3><p><span>Total</span>: ${detail.total}</p><div class="table-wrap"><table class="table"><thead><tr><th>OFFER</th><th>PROVIDER</th><th>STATUS</th><th>AMOUNT</th><th>DATE</th></tr></thead><tbody>
      ${detail.offers.map((row) => `<tr><td translate="no">${e(row.title)}</td><td translate="no">${e(row.provider)}</td><td>${BC.statusPill(row.status)}</td><td>${e(row.amount)}</td><td>${e(BC.fmtDateTime(row.date))}</td></tr>`).join('') || BC.emptyRow(5, 'No offers recorded for this member.')}</tbody></table></div>
      <p class="mini-note">Only submitted or provider-reported offers can be shown. Providers do not report every offer a member opens.</p>
      ${detail.hasMore ? '<button type="button" class="btn soft" id="member-detail-more">Load more</button>' : ''}`;
    $('member-detail-more')?.addEventListener('click', async (event) => {
      event.currentTarget.disabled = true;
      try {
        const result = await BC.api(`/admin/users/${detail.user.id}/details?offset=${detail.offers.length}`);
        if (activeDetail !== detail) return;
        detail.offers.push(...result.offers); detail.hasMore = result.hasMore;
        renderMember();
      } catch (error) { detailError(error); event.currentTarget.disabled = false; }
    });
  };
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-member-detail]');
    if (!button) return;
    const request = ++detailRequest;
    activeDetail = null;
    showDialog('Member details');
    try {
      const result = await BC.api(`/admin/users/${button.dataset.memberDetail}/details`);
      if (request !== detailRequest) return;
      activeDetail = result; renderMember();
    } catch (error) { $('detail-content').textContent = error.message; }
  });

  $('social-settings').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button');
    BC.setLoading(button, true, 'Saving…');
    try {
      const links = Object.fromEntries(Object.keys(labels).map((key) => [key, { url: $('social-' + key).value.trim(), enabled: $('social-' + key + '-enabled').checked }]));
      await BC.api('/admin/social-links', { method: 'PATCH', body: { links } });
      BC.toast('Social links saved');
    } catch (error) { BC.toast(error.message); }
    finally { BC.setLoading(button, false); }
  });
  const paintSecurity = (config) => {
    $('ip-enabled').checked = config.enabled;
    $('ip-block-vpn').checked = config.blockVpn;
    $('ip-threshold').value = config.threshold;
    $('ip-key-status').className = 'status ' + (config.configured && config.enabled ? 'completed' : 'pending');
    $('ip-key-status').textContent = config.configured && config.enabled ? 'Protection active' : 'Protection inactive';
    $('ip-key-note').textContent = config.configured ? 'The API key is configured securely on the server.'
      : 'Add IPQS_API_KEY in Railway to activate real checks. The key must not be placed in website files.';
  };
  $('ip-settings').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button');
    BC.setLoading(button, true, 'Saving…');
    try {
      paintSecurity(await BC.api('/admin/ip-security', { method: 'PATCH', body: {
        enabled: $('ip-enabled').checked, blockVpn: $('ip-block-vpn').checked, threshold: Number($('ip-threshold').value),
      } }));
      BC.toast('IP security settings saved');
    } catch (error) { BC.toast(error.message); }
    finally { BC.setLoading(button, false); }
  });
  $('refresh-admin').addEventListener('click', () => loadGroups());
  await Promise.allSettled([
    loadGroups(),
    (async () => { const result = await BC.api('/admin/withdrawal-methods'); $('account-method').innerHTML += result.methods.map((method) => `<option value="${e(method.slug)}" translate="no">${e(method.name)}</option>`).join(''); })(),
    (async () => { const result = await BC.api('/admin/social-links'); for (const item of result.links) { $('social-' + item.key).value = item.url; $('social-' + item.key + '-enabled').checked = item.enabled; } })(),
    (async () => paintSecurity(await BC.api('/admin/ip-security')))(),
  ].map((promise) => promise.catch((error) => BC.toast(error.message))));
})();
