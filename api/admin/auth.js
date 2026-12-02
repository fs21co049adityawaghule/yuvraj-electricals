'use strict';

const store = require('../_lib/store');
const {
  verifyPassword,
  signToken,
  setSessionCookie,
  clearSessionCookie,
  getAuthenticatedAdmin,
} = require('../_lib/auth');
const { sendJson, sendError, readJsonBody, sanitizeText } = require('../_lib/validation');

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const session = getAuthenticatedAdmin(req);
      if (!session) {
        return sendJson(res, 200, { authenticated: false });
      }
      const user = await store.getAdminById(session.adminId);
      if (!user || !user.is_active) {
        clearSessionCookie(res);
        return sendJson(res, 200, { authenticated: false });
      }
      return sendJson(res, 200, {
        authenticated: true,
        admin: {
          id: user.id,
          username: user.username,
          email: user.email,
          full_name: user.full_name,
          role: user.role,
          last_login_at: user.last_login_at,
        },
        storageMode: store.getStorageMode(),
      });
    }

    if (req.method !== 'POST') {
      return sendError(res, 405, 'Method not allowed');
    }

    const body = await readJsonBody(req);
    const action = sanitizeText(body.action || 'login', 30);

    if (action === 'logout') {
      clearSessionCookie(res);
      return sendJson(res, 200, { success: true, authenticated: false });
    }

    if (action === 'login') {
      const identifier = sanitizeText(body.identifier || body.email || body.username, 160);
      const password = String(body.password || '');

      if (!identifier || !password) {
        return sendError(res, 400, 'Please enter both username/email and password.');
      }

      // Bootstrap initial admin from environment variables if admin_users table is empty
      await store.bootstrapAdminFromEnvIfEmpty();

      const admin = await store.findAdminByIdentifier(identifier);
      if (!admin || !admin.is_active || !verifyPassword(password, admin.password_hash)) {
        return sendError(res, 401, 'Invalid username/email or password.');
      }

      await store.updateAdminLoginTimestamp(admin.id);
      const token = signToken({
        type: 'admin',
        adminId: admin.id,
        username: admin.username,
        email: admin.email,
        full_name: admin.full_name,
        role: admin.role,
      });

      setSessionCookie(res, token);
      return sendJson(res, 200, {
        success: true,
        authenticated: true,
        admin: {
          id: admin.id,
          username: admin.username,
          email: admin.email,
          full_name: admin.full_name,
          role: admin.role,
        },
      });
    }

    if (action === 'change_password') {
      const session = getAuthenticatedAdmin(req);
      if (!session) {
        return sendError(res, 401, 'Unauthorized.');
      }
      const currentPassword = String(body.currentPassword || '');
      const newPassword = String(body.newPassword || '');
      if (newPassword.length < 8) {
        return sendError(res, 400, 'New password must be at least 8 characters long.');
      }
      const admin = await store.getAdminById(session.adminId);
      if (!admin || !verifyPassword(currentPassword, admin.password_hash)) {
        return sendError(res, 400, 'Current password is incorrect.');
      }
      await store.updateAdminPassword(admin.id, newPassword);
      return sendJson(res, 200, { success: true, message: 'Password updated successfully.' });
    }

    return sendError(res, 400, 'Unsupported auth action.');
  } catch (err) {
    console.error('/api/admin/auth error:', err);
    return sendError(res, err.statusCode || 500, err.message || 'Authentication error.');
  }
};
