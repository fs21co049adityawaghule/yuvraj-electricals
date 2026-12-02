'use strict';

const store = require('../_lib/store');
const { requireAdmin } = require('../_lib/auth');
const { sendJson, sendError, readJsonBody, sanitizeText } = require('../_lib/validation');

module.exports = async function handler(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    if (req.method === 'GET') {
      const settings = await store.getSettings();
      return sendJson(res, 200, {
        settings,
        storageMode: store.getStorageMode(),
        supabaseConfigured: store.isSupabaseConfigured(),
      });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const current = await store.getSettings();
      const updated = {
        ...current,
        company_name: sanitizeText(body.company_name || current.company_name || 'Yuvraj Electricals', 120),
        owner_name: sanitizeText(body.owner_name || current.owner_name || 'Yuvraj Shelar', 120),
        phone_primary: sanitizeText(body.phone_primary || current.phone_primary || '9920124975', 30),
        phone_secondary: sanitizeText(body.phone_secondary || current.phone_secondary || '7738411135', 30),
        email: sanitizeText(body.email || current.email || 'yuvrajshelar45@gmail.com', 160),
        tagline: sanitizeText(body.tagline || current.tagline || 'Electrify your business with our expertise.', 200),
      };
      const saved = await store.updateSettings(updated);
      return sendJson(res, 200, { success: true, settings: saved });
    }

    return sendError(res, 405, 'Method not allowed');
  } catch (err) {
    console.error('/api/admin/settings error:', err);
    return sendError(res, err.statusCode || 500, err.message || 'Settings update failed.');
  }
};
