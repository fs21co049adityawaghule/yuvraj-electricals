'use strict';

const store = require('../_lib/store');
const { requireAdmin } = require('../_lib/auth');
const {
  sendJson,
  sendError,
  readJsonBody,
  sanitizeText,
  isValidPhone,
  isValidEmail,
  toNumber,
} = require('../_lib/validation');

module.exports = async function handler(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const urlObj = new URL(req.url, 'http://localhost');
  const id = urlObj.searchParams.get('id');
  const action = urlObj.searchParams.get('action');

  try {
    if (req.method === 'GET') {
      if (action === 'attendance') {
        const empId = urlObj.searchParams.get('employeeId');
        const month = urlObj.searchParams.get('month');
        const year = urlObj.searchParams.get('year');
        if (!empId || !month || !year) {
          return sendError(res, 400, 'employeeId, month, and year are required.');
        }
        const record = await store.getAttendanceRecord(empId, month, year);
        return sendJson(res, 200, { attendance: record });
      }

      if (id) {
        const profile = await store.getEmployeeProfile(id);
        if (!profile) return sendError(res, 404, 'Employee not found.');
        return sendJson(res, 200, profile);
      }

      const filters = {
        status: urlObj.searchParams.get('status') || '',
        search: urlObj.searchParams.get('search') || '',
      };
      const employees = await store.listEmployees(filters);
      return sendJson(res, 200, { employees });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);

      if (body.action === 'save_attendance') {
        const employee_id = sanitizeText(body.employee_id, 80);
        const month = parseInt(body.month, 10);
        const year = parseInt(body.year, 10);
        if (!employee_id || !(month >= 1 && month <= 12) || !(year >= 2000 && year <= 2100)) {
          return sendError(res, 400, 'Valid employee, month (1-12), and year are required.');
        }
        const total_working_days = toNumber(body.total_working_days, -1);
        const actual_working_hours = toNumber(body.actual_working_hours, -1);
        const overtime_hours = toNumber(body.overtime_hours, -1);
        if (total_working_days < 0 || actual_working_hours < 0 || overtime_hours < 0) {
          return sendError(res, 400, 'Working days, working hours, and overtime hours cannot be negative.');
        }

        const record = await store.upsertAttendanceRecord({
          employee_id,
          month,
          year,
          total_working_days,
          actual_working_hours,
          overtime_hours,
          travelling_allowance: body.travelling_allowance,
          other_allowances: toNumber(body.other_allowances, 0),
          deductions: toNumber(body.deductions, 0),
          notes: sanitizeText(body.notes, 500),
        });
        return sendJson(res, 200, { success: true, attendance: record });
      }

      // Register new employee
      const name = sanitizeText(body.name, 120);
      const age = body.age ? parseInt(body.age, 10) : null;
      const email = sanitizeText(body.email, 160);
      const contact_number = sanitizeText(body.contact_number, 30);
      const job_role = sanitizeText(body.job_role, 120);
      const joining_date = sanitizeText(body.joining_date, 20);
      const monthly_basic_salary = toNumber(body.monthly_basic_salary, -1);
      const travelling_allowance = toNumber(body.travelling_allowance, 0);
      const working_hours_per_day = toNumber(body.working_hours_per_day, 8);
      const overtime_wages_per_hour = toNumber(body.overtime_wages_per_hour, 0);
      const status = body.status === 'Inactive' ? 'Inactive' : 'Active';

      if (name.length < 2) return sendError(res, 400, 'Employee name is required.');
      if (age !== null && (age < 18 || age > 100)) return sendError(res, 400, 'Age must be between 18 and 100.');
      if (email && !isValidEmail(email)) return sendError(res, 400, 'Invalid email address.');
      if (!isValidPhone(contact_number)) return sendError(res, 400, 'Valid contact number is required.');
      if (!job_role) return sendError(res, 400, 'Job role is required.');
      if (!joining_date || !/^\d{4}-\d{2}-\d{2}$/.test(joining_date)) {
        return sendError(res, 400, 'Valid joining date (YYYY-MM-DD) is required.');
      }
      if (monthly_basic_salary < 0) return sendError(res, 400, 'Monthly basic salary must be 0 or greater.');
      if (travelling_allowance < 0 || working_hours_per_day <= 0 || overtime_wages_per_hour < 0) {
        return sendError(res, 400, 'Invalid allowance, working hours, or overtime rate.');
      }

      const created = await store.createEmployee({
        name,
        age,
        email,
        contact_number,
        job_role,
        joining_date,
        monthly_basic_salary,
        travelling_allowance,
        working_hours_per_day,
        overtime_wages_per_hour,
        status,
      });

      return sendJson(res, 201, { success: true, employee: created });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const targetId = sanitizeText(body.id || id, 80);
      if (!targetId) return sendError(res, 400, 'Missing employee id.');

      if (body.email && !isValidEmail(body.email)) return sendError(res, 400, 'Invalid email address.');
      if (body.contact_number && !isValidPhone(body.contact_number)) {
        return sendError(res, 400, 'Invalid contact number.');
      }
      if (body.status && !['Active', 'Inactive'].includes(body.status)) {
        return sendError(res, 400, 'Status must be Active or Inactive.');
      }

      const updated = await store.updateEmployee(targetId, body);
      if (!updated) return sendError(res, 404, 'Employee not found.');
      return sendJson(res, 200, { success: true, employee: updated });
    }

    if (req.method === 'DELETE') {
      if (!id) return sendError(res, 400, 'Missing employee id.');
      const deleted = await store.deleteEmployee(id);
      if (!deleted) return sendError(res, 404, 'Employee not found.');
      return sendJson(res, 200, { success: true });
    }

    return sendError(res, 405, 'Method not allowed');
  } catch (err) {
    console.error('/api/admin/employees error:', err);
    return sendError(res, err.statusCode || 500, err.message || 'Employee operation failed.');
  }
};
