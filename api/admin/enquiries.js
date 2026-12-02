'use strict';

const store = require('../_lib/store');
const { requireAdmin, signUploadToken } = require('../_lib/auth');
const {
  sendJson,
  sendError,
  readJsonBody,
  sanitizeText,
  isValidPhone,
  isValidEmail,
  ENQUIRY_STATUSES,
  COMMUNICATION_SOURCES,
  SERVICE_LIST,
} = require('../_lib/validation');

module.exports = async function handler(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const urlObj = new URL(req.url, 'http://localhost');
  const id = urlObj.searchParams.get('id');

  try {
    if (req.method === 'GET') {
      if (id) {
        const enquiry = await store.getEnquiryById(id);
        if (!enquiry) return sendError(res, 404, 'Enquiry not found.');
        return sendJson(res, 200, { enquiry });
      }
      const filters = {
        service: urlObj.searchParams.get('service') || '',
        status: urlObj.searchParams.get('status') || '',
        source: urlObj.searchParams.get('source') || '',
        date: urlObj.searchParams.get('date') || '',
        search: urlObj.searchParams.get('search') || '',
      };
      const enquiries = await store.listEnquiries(filters);
      return sendJson(res, 200, { enquiries });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);

      if (body.action === 'add_note') {
        const enquiryId = sanitizeText(body.enquiryId || id, 80);
        const noteText = sanitizeText(body.note_text || body.noteText, 2000);
        if (!enquiryId || !noteText) {
          return sendError(res, 400, 'Enquiry ID and note text are required.');
        }
        const enquiry = await store.getEnquiryById(enquiryId);
        if (!enquiry) return sendError(res, 404, 'Enquiry not found.');
        const note = await store.addEnquiryNote(enquiryId, noteText, admin.full_name || admin.username);
        return sendJson(res, 201, { success: true, note });
      }

      // Manual enquiry entry (Phone / WhatsApp / Email / Website)
      const customer_name = sanitizeText(body.customer_name, 120);
      const company_name = sanitizeText(body.company_name, 160);
      const phone_number = sanitizeText(body.phone_number, 30);
      const email = sanitizeText(body.email, 160);
      const requested_service = sanitizeText(body.requested_service, 120);
      const panel_type = sanitizeText(body.panel_type, 120);
      const quantity = sanitizeText(body.quantity, 80);
      const preferred_contact = sanitizeText(body.preferred_contact || 'Phone Call', 40);
      const project_description = sanitizeText(body.project_description, 4000);
      const communication_source = sanitizeText(body.communication_source || 'Phone', 30);
      const status = sanitizeText(body.status || 'New', 30);
      const assigned_employee_id = sanitizeText(body.assigned_employee_id, 80) || null;

      if (customer_name.length < 2) return sendError(res, 400, 'Customer name is required.');
      if (!isValidPhone(phone_number)) return sendError(res, 400, 'Valid contact number is required.');
      if (email && !isValidEmail(email)) return sendError(res, 400, 'Invalid email address.');
      if (!SERVICE_LIST.includes(requested_service)) return sendError(res, 400, 'Select a valid service.');
      if (!COMMUNICATION_SOURCES.includes(communication_source)) {
        return sendError(res, 400, 'Invalid communication source.');
      }
      if (!ENQUIRY_STATUSES.includes(status)) return sendError(res, 400, 'Invalid status.');
      if (!project_description) return sendError(res, 400, 'Project description is required.');

      const created = await store.createEnquiry({
        customer_name,
        company_name,
        phone_number,
        email,
        requested_service,
        panel_type,
        quantity,
        preferred_contact,
        project_description,
        communication_source,
        status,
        assigned_employee_id,
      });

      return sendJson(res, 201, {
        success: true,
        enquiry: created,
        uploadToken: signUploadToken(created.id),
      });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const targetId = sanitizeText(body.id || id, 80);
      if (!targetId) return sendError(res, 400, 'Missing enquiry id.');

      const updates = {};
      if (body.customer_name !== undefined) updates.customer_name = sanitizeText(body.customer_name, 120);
      if (body.company_name !== undefined) updates.company_name = sanitizeText(body.company_name, 160);
      if (body.phone_number !== undefined) {
        const ph = sanitizeText(body.phone_number, 30);
        if (!isValidPhone(ph)) return sendError(res, 400, 'Invalid phone number.');
        updates.phone_number = ph;
      }
      if (body.email !== undefined) {
        const em = sanitizeText(body.email, 160);
        if (em && !isValidEmail(em)) return sendError(res, 400, 'Invalid email.');
        updates.email = em;
      }
      if (body.requested_service !== undefined) {
        if (!SERVICE_LIST.includes(body.requested_service)) return sendError(res, 400, 'Invalid service.');
        updates.requested_service = body.requested_service;
      }
      if (body.panel_type !== undefined) updates.panel_type = sanitizeText(body.panel_type, 120);
      if (body.quantity !== undefined) updates.quantity = sanitizeText(body.quantity, 80);
      if (body.preferred_contact !== undefined) updates.preferred_contact = sanitizeText(body.preferred_contact, 40);
      if (body.project_description !== undefined) updates.project_description = sanitizeText(body.project_description, 4000);
      if (body.communication_source !== undefined) {
        if (!COMMUNICATION_SOURCES.includes(body.communication_source)) {
          return sendError(res, 400, 'Invalid communication source.');
        }
        updates.communication_source = body.communication_source;
      }
      if (body.status !== undefined) {
        if (!ENQUIRY_STATUSES.includes(body.status)) return sendError(res, 400, 'Invalid status.');
        updates.status = body.status;
      }
      if (body.assigned_employee_id !== undefined) {
        updates.assigned_employee_id = sanitizeText(body.assigned_employee_id, 80) || null;
      }

      const updated = await store.updateEnquiry(targetId, updates);
      if (!updated) return sendError(res, 404, 'Enquiry not found.');
      return sendJson(res, 200, { success: true, enquiry: updated });
    }

    if (req.method === 'DELETE') {
      const targetId = id;
      if (!targetId) return sendError(res, 400, 'Missing enquiry id.');
      const deleted = await store.deleteEnquiry(targetId);
      if (!deleted) return sendError(res, 404, 'Enquiry not found.');
      return sendJson(res, 200, { success: true });
    }

    return sendError(res, 405, 'Method not allowed');
  } catch (err) {
    console.error('/api/admin/enquiries error:', err);
    return sendError(res, err.statusCode || 500, err.message || 'Enquiry operation failed.');
  }
};
