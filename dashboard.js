(function () {
  const STEPS = [
    '1. Registreren via broker-link',
    '2. MT5 RAW ECN-account aanmaken',
    '3. Minimaal €1.000 storten',
    '4. Gegevens doorsturen',
    '5. MetaCopier-registratie',
    '6. MetaCopier-project',
    '7. Broker-account koppelen',
    '8. HRC ALGO-signaal volgen',
    '9. Trades volgen in MT5',
    '10. Onboarding afgerond',
  ];
  const BROKERS = ['Vantage', 'Star Trader', 'PU Prime', 'Ultima Markets', 'VT Markets', 'Bullwaves', 'Kudo Trade'];
  const CPA_LABELS = { geen: 'Nog geen', bevestigd: 'Bevestigd', uitbetaald: 'Uitbetaald' };
  const PW_KEY = 'biematic_dashboard_pw';

  const $ = (id) => document.getElementById(id);
  const form = $('customer-form');
  const euro = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
  let password = sessionStorage.getItem(PW_KEY);
  let customers = null;
  let editingId = null;

  // Tekst uit de database gaat alleen via textContent de pagina in (geen innerHTML).
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  async function api(name, options = {}) {
    const res = await fetch('/.netlify/functions/' + name, {
      ...options,
      headers: { 'x-dashboard-password': password },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error(body.error || 'Er ging iets mis (code ' + res.status + ').');
      error.status = res.status;
      throw error;
    }
    return body;
  }

  function card(label, value, note, source) {
    const node = el('div', undefined, 'card');
    const head = el('div', undefined, 'label');
    head.append(el('span', label), el('span', source === 'live' ? 'LIVE' : 'HANDMATIG', 'chip ' + (source === 'live' ? 'live' : 'manual')));
    node.append(head, el('div', value, 'value'), el('div', note, 'note'));
    return node;
  }

  function bars(container, rows, format = String) {
    const max = Math.max(1, ...rows.map((r) => r[1]));
    container.replaceChildren(...rows.map(([label, count]) => {
      const row = el('div', undefined, 'bar-row');
      const track = el('div', undefined, 'bar-track');
      const fill = el('div', undefined, 'bar-fill');
      fill.style.width = Math.max(0, count / max) * 100 + '%';
      track.append(fill);
      row.append(el('span', label), track, el('span', format(count), 'bar-count'));
      return row;
    }));
  }

  function renderCustomers() {
    // Zonder geladen data tonen we een streepje, nooit een verzonnen nul.
    const known = customers !== null;
    const list = customers || [];
    const sum = (rows) => rows.reduce((total, c) => total + Number(c.cpa_amount), 0);
    const paid = list.filter((c) => c.cpa_status === 'uitbetaald');
    const open = list.filter((c) => c.cpa_status === 'bevestigd');
    const month = new Date().toLocaleDateString('sv-SE').slice(0, 7);
    const thisMonth = paid.filter((c) => (c.cpa_paid_on || '').startsWith(month));
    const money = (rows) => (known ? euro.format(sum(rows)) : '–');

    $('cpa-cards').replaceChildren(
      card('CPA-omzet ontvangen', money(paid), paid.length + ' uitbetaald, totaal', 'manual'),
      card('Ontvangen deze maand', money(thisMonth), thisMonth.length + ' uitbetaald', 'manual'),
      card('Nog te ontvangen', money(open), open.length + ' bevestigd, geen omzet tot uitbetaling', 'manual'),
      card('Klanten', known ? String(list.length) : '–', 'In je klantenlijst', 'manual'),
    );

    if (known) {
      bars($('step-bars'), STEPS.map((label, i) => [label, list.filter((c) => c.onboarding_step === i + 1).length]));
    } else {
      $('step-bars').replaceChildren(el('div', 'Klantgegevens niet geladen.', 'empty'));
    }

    $('customer-rows').replaceChildren(...list.map((c) => {
      const tr = el('tr');
      [c.name, c.broker, STEPS[c.onboarding_step - 1], CPA_LABELS[c.cpa_status],
        c.cpa_status === 'geen' ? '—' : euro.format(c.cpa_amount)].forEach((v) => tr.append(el('td', v)));
      const edit = el('button', 'Wijzig', 'small');
      edit.type = 'button';
      edit.addEventListener('click', () => startEdit(c));
      const remove = el('button', 'Verwijder', 'small danger');
      remove.type = 'button';
      remove.addEventListener('click', () => removeCustomer(c));
      const cell = el('td');
      cell.append(edit, remove);
      tr.append(cell);
      return tr;
    }));
    $('no-customers').hidden = !known || list.length > 0;
  }

  function renderClicks(data) {
    $('click-cards').replaceChildren(
      card('Broker-kliks', data ? String(data.totalBrokerClicks) : '–', 'Interesse, geen aanmelding', 'live'),
      card('MetaCopier-doorkliks', data ? String(data.totalMetacopierClicks) : '–', 'Vanaf de website', 'live'),
      card('Broker → MetaCopier', data ? data.conversionRate + '%' : '–', '% bezoekers dat ook doorklikte', 'live'),
    );
    if (!data) return;
    const perBroker = Object.entries(data.clicksPerBroker).sort((a, b) => b[1] - a[1]);
    if (perBroker.length) bars($('broker-bars'), perBroker);
    else $('broker-bars').replaceChildren(el('div', 'Nog geen kliks.', 'empty'));
    $('event-rows').replaceChildren(...data.recentEvents.map((e) => {
      const tr = el('tr');
      [new Date(e.created_at).toLocaleString('nl-NL'), e.event_type, e.broker || '—', e.referrer || '—']
        .forEach((v) => tr.append(el('td', v)));
      return tr;
    }));
  }

  const HISTORY_STATUS = { geen: 'Geen CPA', lots_opened: 'Lots opened', pending: 'Pending', triggered: 'Triggered', teruggedraaid: 'Teruggedraaid' };
  const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  let history = null;

  function monthLabel(key) {
    if (key === 'onbekend') return 'Datum onbekend';
    const [y, m] = key.split('-');
    return MONTHS[Number(m) - 1] + " '" + y.slice(2);
  }

  function renderHistory() {
    const known = history !== null;
    const rows = history || [];
    const amount = (r) => Number(r.cpa_amount) || 0;
    const earned = rows.filter((r) => r.cpa_status === 'triggered' || r.cpa_status === 'teruggedraaid');
    const triggered = rows.filter((r) => r.cpa_status === 'triggered');
    const sum = (list) => list.reduce((t, r) => t + amount(r), 0);
    const paid = triggered.filter((r) => r.paid === 'betaald');
    const unpaid = triggered.filter((r) => r.paid === 'niet betaald');
    const expected = rows.filter((r) => r.cpa_status === 'lots_opened');
    const accounts = new Set(rows.map((r) => r.account_id || 'naam:' + r.name.toLowerCase() + '|' + (r.broker || '')));
    const money = (v) => (known ? euro.format(v) : '–');

    $('history-cards').replaceChildren(
      card('Totaal opgeleverd', money(sum(earned)), triggered.length + ' CPA-triggers, netto na terugboekingen', 'manual'),
      card('Betaald ontvangen', money(sum(paid)), paid.length + ' triggers gemarkeerd als betaald', 'manual'),
      card('Nog niet betaald', money(sum(unpaid)), unpaid.length + ' triggers; rest heeft geen betaalstatus', 'manual'),
      card('Aanmeldingen', known ? String(accounts.size) : '–', 'Unieke broker-accounts', 'manual'),
      card('In de pijplijn', money(sum(expected)), expected.length + ' met lots opened, nog geen CPA', 'manual'),
    );

    const perMonth = {};
    earned.forEach((r) => {
      const key = (r.event_date || r.registered_on || '').slice(0, 7) || 'onbekend';
      perMonth[key] = (perMonth[key] || 0) + amount(r);
    });
    const best = Object.entries(perMonth).filter(([k]) => k !== 'onbekend').sort((a, b) => b[1] - a[1])[0];

    $('history-overview-cards').replaceChildren(
      card('Totaal opgeleverd', money(sum(earned)), triggered.length + ' CPA-triggers, netto', 'manual'),
      card('Betaald ontvangen', money(sum(paid)), money(sum(unpaid)) + ' nog niet betaald', 'manual'),
      card('Aanmeldingen', known ? String(accounts.size) : '–', 'Unieke broker-accounts', 'manual'),
      card('Beste maand', best ? euro.format(best[1]) : '–', best ? monthLabel(best[0]) : 'Geen data', 'manual'),
    );

    if (!known) {
      ['history-months', 'history-brokers', 'history-rows'].forEach((id) => $(id).replaceChildren());
      return;
    }
    const monthKeys = Object.keys(perMonth).sort((a, b) => (a === 'onbekend') - (b === 'onbekend') || a.localeCompare(b));
    bars($('history-months'), monthKeys.map((k) => [monthLabel(k), perMonth[k]]), (v) => euro.format(v));

    const perBroker = {};
    rows.forEach((r) => {
      const key = r.broker || 'Onbekend';
      perBroker[key] = perBroker[key] || new Set();
      perBroker[key].add(r.account_id || r.name);
    });
    bars($('history-brokers'), Object.entries(perBroker).map(([b, s]) => [b, s.size]).sort((a, b) => b[1] - a[1]));

    const query = $('history-search').value.trim().toLowerCase();
    const visible = rows.filter((r) => !query ||
      [r.name, r.email, r.broker, r.account_id].some((v) => (v || '').toLowerCase().includes(query)));
    $('history-rows').replaceChildren(...visible.map((r) => {
      const tr = el('tr');
      const date = r.event_date || r.registered_on;
      [date ? new Date(date).toLocaleDateString('nl-NL') : '—', r.name, r.email || '—', r.broker || '—', r.account_id || '—',
        HISTORY_STATUS[r.cpa_status] || r.cpa_status, amount(r) ? euro.format(amount(r)) : '—', r.paid]
        .forEach((v) => tr.append(el('td', v)));
      return tr;
    }));
    $('no-history').hidden = rows.length > 0;
  }

  async function load() {
    const [clicks, clients, hist] = await Promise.allSettled([api('dashboard-data'), api('customers'), api('cpa-history')]);
    if ([clicks, clients, hist].some((r) => r.status === 'rejected' && r.reason.status === 401)) {
      logout('Onjuist wachtwoord.');
      return;
    }
    if (clicks.status === 'rejected' && clients.status === 'rejected') {
      $('login-error').textContent = 'Kon geen gegevens laden.';
      if ($('app').hidden) return;
    }
    sessionStorage.setItem(PW_KEY, password);
    $('login').hidden = true;
    $('app').hidden = false;
    customers = clients.status === 'fulfilled' ? clients.value.customers : null;
    renderCustomers();
    renderClicks(clicks.status === 'fulfilled' ? clicks.value : null);
    history = hist.status === 'fulfilled' ? hist.value.rows : null;
    renderHistory();
    const problems = [];
    if (hist.status === 'rejected') problems.push('Historie: ' + hist.reason.message);
    if (clients.status === 'rejected') problems.push('Klanten: ' + clients.reason.message);
    if (clicks.status === 'rejected') problems.push('Kliks: ' + clicks.reason.message);
    $('app-error').textContent = problems.join(' ');
    $('refreshed').textContent = 'Bijgewerkt ' + new Date().toLocaleTimeString('nl-NL');
  }

  function logout(message) {
    sessionStorage.removeItem(PW_KEY);
    password = null;
    customers = null;
    history = null;
    ['customer-rows', 'event-rows', 'cpa-cards', 'click-cards', 'step-bars', 'broker-bars',
      'history-cards', 'history-overview-cards', 'history-months', 'history-brokers', 'history-rows']
      .forEach((id) => $(id).replaceChildren());
    resetForm();
    $('app').hidden = true;
    $('login').hidden = false;
    $('password').value = '';
    $('login-error').textContent = message || '';
  }

  function syncCpaFields() {
    const status = form.elements.cpa_status.value;
    form.elements.cpa_amount.disabled = status === 'geen';
    form.elements.cpa_amount.required = status !== 'geen';
    form.elements.cpa_paid_on.disabled = status !== 'uitbetaald';
    form.elements.cpa_paid_on.required = status === 'uitbetaald';
    if (status === 'geen') form.elements.cpa_amount.value = '';
    if (status !== 'uitbetaald') form.elements.cpa_paid_on.value = '';
  }

  function resetForm() {
    editingId = null;
    form.reset();
    syncCpaFields();
    $('form-title').textContent = 'Klant toevoegen';
    $('cancel').hidden = true;
  }

  function startEdit(c) {
    editingId = c.id;
    ['name', 'broker', 'onboarding_step', 'cpa_status'].forEach((key) => { form.elements[key].value = c[key]; });
    syncCpaFields();
    form.elements.cpa_amount.value = c.cpa_status === 'geen' ? '' : c.cpa_amount;
    form.elements.cpa_paid_on.value = c.cpa_paid_on || '';
    $('form-title').textContent = 'Klant wijzigen';
    $('cancel').hidden = false;
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function mutate(method, payload) {
    $('app-error').textContent = '';
    try {
      await api('customers', { method, body: JSON.stringify(payload) });
      resetForm();
      await load();
    } catch (error) {
      if (error.status === 401) logout('Onjuist wachtwoord.');
      else $('app-error').textContent = error.message;
    }
  }

  function removeCustomer(c) {
    if (confirm('"' + c.name + '" definitief verwijderen? Ook het CPA-bedrag verdwijnt uit je omzet.')) {
      mutate('DELETE', { id: c.id });
    }
  }

  BROKERS.forEach((b) => form.elements.broker.append(new Option(b, b)));
  STEPS.forEach((s, i) => form.elements.onboarding_step.append(new Option(s, String(i + 1))));
  syncCpaFields();

  form.elements.cpa_status.addEventListener('change', syncCpaFields);
  $('cancel').addEventListener('click', resetForm);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    $('save').disabled = true;
    const payload = Object.fromEntries(new FormData(form));
    if (editingId) payload.id = editingId;
    await mutate(editingId ? 'PUT' : 'POST', payload);
    $('save').disabled = false;
  });

  document.querySelectorAll('nav button[data-page]').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('nav button[data-page]').forEach((b) => b.classList.toggle('active', b === button));
      document.querySelectorAll('[data-section]').forEach((s) => { s.hidden = s.dataset.section !== button.dataset.page; });
      $('title').textContent = button.textContent;
    });
  });

  $('login-form').addEventListener('submit', (event) => {
    event.preventDefault();
    $('login-error').textContent = '';
    password = $('password').value;
    load();
  });
  $('refresh').addEventListener('click', load);
  $('history-search').addEventListener('input', renderHistory);
  $('logout').addEventListener('click', () => logout());

  if (password) load();
})();
