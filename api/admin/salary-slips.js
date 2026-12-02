'use strict';

const store = require('../_lib/store');
const { requireAdmin } = require('../_lib/auth');
const { generateSalarySlipPdfBuffer } = require('../_lib/pdf');
const { sendJson, sendError, readJsonBody, sanitizeText } = require('../_lib/validation');

module.exports = async function handler(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const urlObj = new URL(req.url, 'http://localhost');
  const id = urlObj.searchParams.get('id');
  const action = urlObj.searchParams.get('action');

  try {
    if (req.method === 'GET') {
      if (action === 'pdf' && id) {
        const slip = await store.getSalarySlipById(id);
        if (!slip) return sendError(res, 404, 'Salary slip not found.');
        const settings = await store.getSettings();
        const pdfBuffer = await generateSalarySlipPdfBuffer(slip, settings);
        const filename = `${slip.slip_number || 'salary-slip'}.pdf`;

        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Length', pdfBuffer.length);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader(
          'Content-Disposition',
          `${urlObj.searchParams.get('inline') === '1' ? 'inline' : 'attachment'}; filename="${filename}"`
        );
        res.end(pdfBuffer);
        return;
      }

      if (id) {
        const slip = await store.getSalarySlipById(id);
        if (!slip) return sendError(res, 404, 'Salary slip not found.');
        return sendJson(res, 200, { slip });
      }

      const filters = {
        employeeId: urlObj.searchParams.get('employeeId') || '',
        month: urlObj.searchParams.get('month') || '',
        year: urlObj.searchParams.get('year') || '',
      };
      const slips = await store.listSalarySlips(filters);
      return sendJson(res, 200, { slips });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const employee_id = sanitizeText(body.employee_id, 80);
      const salary_month = parseInt(body.salary_month, 10);
      const salary_year = parseInt(body.salary_year, 10);

      if (!employee_id || !(salary_month >= 1 && salary_month <= 12) || !(salary_year >= 2000 && salary_year <= 2100)) {
        return sendError(res, 400, 'Please select a valid employee, salary month, and salary year.');
      }

      const result = await store.generateOrUpdateSalarySlip({
        employee_id,
        salary_month,
        salary_year,
        other_allowances: body.other_allowances,
        deductions: body.deductions,
        confirmOverwrite: Boolean(body.confirmOverwrite),
        generated_by: admin.full_name || admin.username || 'Admin',
      });

      return sendJson(res, 201, {
        success: true,
        slip: result.slip,
        usedAttendanceRecord: result.usedAttendanceRecord,
      });
    }

    if (req.method === 'DELETE') {
      if (!id) return sendError(res, 400, 'Missing salary slip id.');
      const deleted = await store.deleteSalarySlip(id);
      if (!deleted) return sendError(res, 404, 'Salary slip not found.');
      return sendJson(res, 200, { success: true });
    }

    return sendError(res, 405, 'Method not allowed');
  } catch (err) {
    console.error('/api/admin/salary-slips error:', err);
    if (err.code === 'DUPLICATE_SALARY_SLIP') {
      res.statusCode = 409;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error: err.message,
          code: 'DUPLICATE_SALARY_SLIP',
          existingSlip: err.existingSlip,
        })
      );
      return;
    }
    return sendError(res, err.statusCode || 500, err.message || 'Salary slip operation failed.');
  }
};
