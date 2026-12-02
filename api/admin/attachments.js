'use strict';

const store = require('../_lib/store');
const { requireAdmin } = require('../_lib/auth');
const { sendError } = require('../_lib/validation');

module.exports = async function handler(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  if (req.method !== 'GET') {
    return sendError(res, 405, 'Method not allowed');
  }

  try {
    const urlObj = new URL(req.url, 'http://localhost');
    const id = urlObj.searchParams.get('id');
    const inline = urlObj.searchParams.get('inline') === '1';

    if (!id) {
      return sendError(res, 400, 'Missing attachment id.');
    }

    const result = await store.getAttachmentWithBuffer(id);
    if (!result) {
      return sendError(res, 404, 'Attachment not found.');
    }

    const { meta, buffer } = result;
    const safeDownloadName = String(meta.original_filename || 'attachment').replace(/["\r\n]/g, '_');

    res.statusCode = 200;
    res.setHeader('Content-Type', meta.mime_type || 'application/octet-stream');
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename="${safeDownloadName}"`
    );
    res.end(buffer);
  } catch (err) {
    console.error('GET /api/admin/attachments error:', err);
    return sendError(res, err.statusCode || 500, err.message || 'Failed to download attachment.');
  }
};
