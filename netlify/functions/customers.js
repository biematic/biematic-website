const { createClient } = require('@supabase/supabase-js');
const { checkPassword } = require('../lib/auth');

const BROKERS = ['Vantage', 'Star Trader', 'PU Prime', 'Ultima Markets', 'VT Markets', 'Bullwaves', 'Kudo Trade'];
const CPA_STATUSES = ['geen', 'bevestigd', 'uitbetaald'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (statusCode, data) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(data),
});

function validate(input) {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const step = Number(input.onboarding_step);
  const status = input.cpa_status;
  const amount = status === 'geen' ? 0 : Number(input.cpa_amount);
  const paidOn = status === 'uitbetaald' ? input.cpa_paid_on : null;

  if (!name || name.length > 80) return { error: 'Naam is verplicht (maximaal 80 tekens).' };
  if (!BROKERS.includes(input.broker)) return { error: 'Kies een geldige broker.' };
  if (!Number.isInteger(step) || step < 1 || step > 10) return { error: 'Kies een geldige stap.' };
  if (!CPA_STATUSES.includes(status)) return { error: 'Kies een geldige CPA-status.' };
  if (!Number.isFinite(amount) || amount < 0 || amount > 100000) return { error: 'CPA-bedrag is ongeldig.' };
  if (status !== 'geen' && amount === 0) return { error: 'Vul het CPA-bedrag in.' };
  if (status === 'uitbetaald' && !/^\d{4}-\d{2}-\d{2}$/.test(paidOn || '')) {
    return { error: 'Vul de datum van uitbetaling in.' };
  }

  return {
    row: {
      name,
      broker: input.broker,
      onboarding_step: step,
      cpa_status: status,
      cpa_amount: Math.round(amount * 100) / 100,
      cpa_paid_on: paidOn,
    },
  };
}

exports.handler = async (event) => {
  const denied = await checkPassword(event);
  if (denied) return denied;

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const fail = (error) => {
    console.error('Supabase customers failed:', JSON.stringify(error));
    return json(500, { error: 'Databasefout. Bekijk de Netlify-logs.' });
  };

  if (event.httpMethod === 'GET') {
    const { data, error } = await supabase
      .from('customers')
      .select('id, name, broker, onboarding_step, cpa_status, cpa_amount, cpa_paid_on, updated_at')
      .order('updated_at', { ascending: false });
    return error ? fail(error) : json(200, { customers: data });
  }

  let input;
  try {
    input = JSON.parse(event.body || '{}') || {};
  } catch (err) {
    return json(400, { error: 'Ongeldige invoer.' });
  }

  if (event.httpMethod === 'DELETE') {
    if (!UUID.test(input.id || '')) return json(400, { error: 'Ongeldige klant.' });
    const { error } = await supabase.from('customers').delete().eq('id', input.id);
    return error ? fail(error) : json(200, { ok: true });
  }

  if (event.httpMethod !== 'POST' && event.httpMethod !== 'PUT') {
    return json(405, { error: 'Methode niet toegestaan.' });
  }

  const { row, error: invalid } = validate(input);
  if (invalid) return json(400, { error: invalid });

  if (event.httpMethod === 'POST') {
    const { error } = await supabase.from('customers').insert(row);
    return error ? fail(error) : json(201, { ok: true });
  }

  if (!UUID.test(input.id || '')) return json(400, { error: 'Ongeldige klant.' });
  const { error } = await supabase
    .from('customers')
    .update({ ...row, updated_at: new Date().toISOString() })
    .eq('id', input.id);
  return error ? fail(error) : json(200, { ok: true });
};
