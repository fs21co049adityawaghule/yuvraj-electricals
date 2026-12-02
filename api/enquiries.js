'use strict';

const store = require('./_lib/store');
const { signUploadToken } = require('./_lib/auth');
const {
  sendJson,
  sendError,
  readJsonBody,
  sanitizeText,
  isValidPhone,
  isValidEmail,
  SERVICE_LIST,
} = require('./_lib/validation');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendError(res, 405, 'Method not allowed');
  }

  try {
    const body = await readJsonBody(req);
    const customer_name = sanitizeText(body.customerName || body.customer_name, 120);
    const company_name = sanitizeText(body.companyName || body.company_name, 160);
    const phone_number = sanitizeText(body.phoneNumber || body.phone_number, 30);
    const email = sanitizeText(body.emailAddress || body.email, 160);
    const requested_service = sanitizeText(body.serviceRequired || body.requested_service, 120);
    const panel_type = sanitizeText(body.panelType || body.panel_type, 120);
    const quantity = sanitizeText(body.quantity, 80);
    const preferred_contact = sanitizeText(body.contactMethod || body.preferred_contact || 'WhatsApp', 40);
    const project_description = sanitizeText(body.projectDesc || body.project_description, 4000);

    if (customer_name.length < 2) {
      return sendError(res, 400, 'Please enter your name (at least 2 characters).');
    }
    if (!isValidPhone(phone_number)) {
      return sendError(res, 400, 'Please enter a valid 10-digit phone number.');
    }
    if (email && !isValidEmail(email)) {
      return sendError(res, 400, 'Please enter a valid email address.');
    }
    if (!requested_service || !SERVICE_LIST.includes(requested_service)) {
      return sendError(res, 400, 'Please select a valid service.');
    }
    if (project_description.length < 10) {
      return sendError(res, 400, 'Please describe your project requirements (at least 10 characters).');
    }

    const enquiry = await store.createEnquiry({
      customer_name,
      company_name,
      phone_number,
      email,
      requested_service,
      panel_type,
      quantity,
      preferred_contact,
      project_description,
      communication_source: 'Website',
      status: 'New',
    });

    const uploadToken = signUploadToken(enquiry.id);

    return sendJson(res, 201, {
      success: true,
      enquiry: {
        id: enquiry.id,
        enquiry_ref: enquiry.enquiry_ref,
        created_at: enquiry.created_at,
      },
      uploadToken,
    });
  } catch (err) {
    console.error('POST /api/enquiries error:', err);
    return sendError(res, err.statusCode || 500, err.message || 'Failed to submit enquiry.');
  }
};
