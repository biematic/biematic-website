const crypto = require('crypto');

const hash = (value) => crypto.createHash('sha256').update(String(value)).digest();

// Geeft null terug bij een geldig wachtwoord, anders de foutrespons.
exports.checkPassword = async (event) => {
  const given = event.headers['x-dashboard-password'];
  const expected = process.env.DASHBOARD_PASSWORD;

  if (given && expected && crypto.timingSafeEqual(hash(given), hash(expected))) {
    return null;
  }

  // Vertraagt het raden van wachtwoorden; het is geen volledige rate limit.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  return { statusCode: 401, body: 'Unauthorized' };
};
