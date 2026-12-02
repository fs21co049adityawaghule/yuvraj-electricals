'use strict';

const ALLOWED_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif',
  '.pdf', '.doc', '.docx', '.ppt', '.pptx',
  '.xls', '.xlsx', '.csv', '.txt', '.zip',
  '.dwg', '.dxf'
]);

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/plain',
  'application/zip',
  'application/x-zip-compressed',
  'application/acad',
  'image/vnd.dwg',
  'application/dxf',
  'application/octet-stream' // Some browsers report CAD/ZIP/DOCX as octet-stream; extension check still enforces safety
]);

const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB per file (Vercel serverless compatible)
const MAX_FILES_PER_ENQUIRY = 5;

const ENQUIRY_STATUSES = [
  'New',
  'Contacted',
  'Quotation Sent',
  'In Progress',
  'Completed',
  'Cancelled',
];

const COMMUNICATION_SOURCES = ['Website', 'Phone', 'WhatsApp', 'Email'];

const TASK_PRIORITIES = ['High', 'Medium', 'Low'];
const TASK_STATUSES = ['Pending', 'In Progress', 'Completed'];

const SERVICE_LIST = [
  'Panel Wiring',
  'Panel Assembly',
  'Busbar Assembly',
  'Door Cutout & Glass Fitting',
  'Panel Fabrication',
  'PLC Panel Wiring',
  'VFD Panel Wiring',
  'PLC & VFD Integration',
  'Other Electrical Services',
];

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function sendError(res, statusCode, message, details = null) {
  const payload = { error: message };
  if (details) payload.details = details;
  sendJson(res, statusCode, payload);
}

async function readJsonBody(req, maxBytes = 1024 * 1024) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request payload too large'));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON request body'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeText(val, maxLen = 2000) {
  if (val === null || val === undefined) return '';
  return String(val).trim().slice(0, maxLen);
}

function isValidPhone(phone) {
  const cleaned = String(phone || '').replace(/[\s\-+()]/g, '');
  return /^\d{10,15}$/.test(cleaned);
}

function isValidEmail(email) {
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
}

function getFileExtension(filename) {
  const base = String(filename || '').trim().toLowerCase();
  const idx = base.lastIndexOf('.');
  return idx >= 0 ? base.slice(idx) : '';
}

function sanitizeFilename(filename) {
  return String(filename || 'attachment')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 120);
}

function validateAttachmentMeta(filename, mimeType, fileSize) {
  const ext = getFileExtension(filename);
  if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
    return `Unsupported file extension "${ext || 'none'}". Allowed: PNG, JPG, JPEG, PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, CSV, TXT, ZIP, DWG, DXF.`;
  }
  if (mimeType && !ALLOWED_MIME_TYPES.has(String(mimeType).toLowerCase())) {
    return `Unsupported MIME type "${mimeType}".`;
  }
  if (typeof fileSize === 'number' && fileSize > MAX_FILE_SIZE_BYTES) {
    return `File "${filename}" exceeds maximum allowed size of 4 MB.`;
  }
  if (typeof fileSize === 'number' && fileSize <= 0) {
    return `File "${filename}" appears to be empty.`;
  }
  return null;
}

function toNumber(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function roundCurrency(val) {
  return Math.round((toNumber(val, 0) + Number.EPSILON) * 100) / 100;
}

module.exports = {
  ALLOWED_EXTENSIONS,
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_PER_ENQUIRY,
  ENQUIRY_STATUSES,
  COMMUNICATION_SOURCES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  SERVICE_LIST,
  sendJson,
  sendError,
  readJsonBody,
  sanitizeText,
  isValidPhone,
  isValidEmail,
  getFileExtension,
  sanitizeFilename,
  validateAttachmentMeta,
  toNumber,
  roundCurrency,
};
