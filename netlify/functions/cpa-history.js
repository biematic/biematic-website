const { createClient } = require('@supabase/supabase-js');
const { checkPassword } = require('../lib/auth');

const json = (statusCode, data) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(data),
});

// Alleen-lezen: de historie komt uit een eenmalige import in Supabase.
exports.handler = async (event) => {
  const denied = await checkPassword(event);
  if (denied) return denied;
  if (event.httpMethod !== 'GET') return json(405, { error: 'Methode niet toegestaan.' });

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await supabase
    .from('cpa_history')
    .select('account_id, name, email, broker, registered_on, cpa_status, cpa_amount, paid, event_date')
    .order('event_date', { ascending: false, nullsFirst: false })
    .limit(5000);

  if (error) {
    console.error('Supabase cpa_history failed:', JSON.stringify(error));
    return json(500, { error: 'Databasefout. Bekijk de Netlify-logs.' });
  }
  return json(200, { rows: data });
};
