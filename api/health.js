'use strict';

const store = require('./_lib/store');
const { sendJson } = require('./_lib/validation');

module.exports = async function handler(req, res) {
  const mode = store.getStorageMode();
  return sendJson(res, mode === 'unconfigured' ? 503 : 200, {
    ok: mode !== 'unconfigured',
    storageMode: mode,
    supabaseConfigured: store.isSupabaseConfigured(),
    timestamp: new Date().toISOString(),
  });
};
