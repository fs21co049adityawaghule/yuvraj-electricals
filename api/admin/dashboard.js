'use strict';

const store = require('../_lib/store');
const { requireAdmin } = require('../_lib/auth');
const { sendJson, sendError } = require('../_lib/validation');

module.exports = async function handler(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  if (req.method !== 'GET') {
    return sendError(res, 405, 'Method not allowed');
  }

  try {
    const stats = await store.getDashboardStats();
    return sendJson(res, 200, {
      ...stats,
      storageMode: store.getStorageMode(),
    });
  } catch (err) {
    console.error('GET /api/admin/dashboard error:', err);
    return sendError(res, err.statusCode || 500, err.message || 'Failed to load dashboard data.');
  }
};
