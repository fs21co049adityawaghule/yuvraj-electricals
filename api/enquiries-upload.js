'use strict';

const Busboy = require('busboy');
const store = require('./_lib/store');
const { verifyUploadToken, getAuthenticatedAdmin } = require('./_lib/auth');
const {
  sendJson,
  sendError,
  validateAttachmentMeta,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_PER_ENQUIRY,
} = require('./_lib/validation');

function parseMultipartSingleFile(req) {
  return new Promise((resolve, reject) => {
    const busboy = Busboy({
      headers: req.headers,
      limits: {
        files: 1,
        fileSize: MAX_FILE_SIZE_BYTES,
      },
    });

    const fields = {};
    let fileResult = null;
    let fileLimitHit = false;

    busboy.on('field', (name, val) => {
      fields[name] = val;
    });

    busboy.on('file', (fieldname, file, info) => {
      const { filename, mimeType } = info;
      const chunks = [];
      file.on('data', chunk => chunks.push(chunk));
      file.on('limit', () => {
        fileLimitHit = true;
      });
      file.on('end', () => {
        fileResult = {
          fieldname,
          filename,
          mimeType,
          buffer: Buffer.concat(chunks),
        };
      });
    });

    busboy.on('finish', () => {
      if (fileLimitHit) {
        return reject(Object.assign(new Error('File exceeds the 4 MB size limit.'), { statusCode: 413 }));
      }
      resolve({ fields, file: fileResult });
    });

    busboy.on('error', reject);
    req.pipe(busboy);
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendError(res, 405, 'Method not allowed');
  }

  try {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('multipart/form-data')) {
      return sendError(res, 400, 'Expected multipart/form-data upload.');
    }

    const { fields, file } = await parseMultipartSingleFile(req);
    const urlObj = new URL(req.url, 'http://localhost');
    const enquiryId = fields.enquiryId || urlObj.searchParams.get('enquiryId');
    const uploadToken = fields.uploadToken || req.headers['x-upload-token'];

    if (!enquiryId) {
      return sendError(res, 400, 'Missing enquiryId for attachment upload.');
    }

    // Authorize via either signed upload token from enquiry creation OR authenticated admin
    const isAdmin = Boolean(getAuthenticatedAdmin(req));
    if (!isAdmin && !verifyUploadToken(uploadToken, enquiryId)) {
      return sendError(res, 403, 'Invalid or expired upload authorization.');
    }

    const enquiry = await store.getEnquiryById(enquiryId);
    if (!enquiry) {
      return sendError(res, 404, 'Enquiry record not found.');
    }

    const currentCount = await store.countEnquiryAttachments(enquiryId);
    if (currentCount >= MAX_FILES_PER_ENQUIRY) {
      return sendError(res, 400, `Maximum ${MAX_FILES_PER_ENQUIRY} attachments allowed per enquiry.`);
    }

    if (!file || !file.filename) {
      return sendError(res, 400, 'No file was provided.');
    }

    const validationError = validateAttachmentMeta(file.filename, file.mimeType, file.buffer.length);
    if (validationError) {
      return sendError(res, 400, validationError);
    }

    const saved = await store.saveEnquiryAttachment({
      enquiryId,
      originalFilename: file.filename,
      mimeType: file.mimeType,
      buffer: file.buffer,
    });

    return sendJson(res, 201, {
      success: true,
      attachment: saved,
    });
  } catch (err) {
    console.error('POST /api/enquiries-upload error:', err);
    return sendError(res, err.statusCode || 500, err.message || 'File upload failed.');
  }
};
