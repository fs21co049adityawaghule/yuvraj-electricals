'use strict';

const store = require('../_lib/store');
const { requireAdmin } = require('../_lib/auth');
const {
  sendJson,
  sendError,
  readJsonBody,
  sanitizeText,
  TASK_PRIORITIES,
  TASK_STATUSES,
} = require('../_lib/validation');

module.exports = async function handler(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const urlObj = new URL(req.url, 'http://localhost');
  const id = urlObj.searchParams.get('id');

  try {
    if (req.method === 'GET') {
      const filters = {
        date: urlObj.searchParams.get('date') || '',
        employeeId: urlObj.searchParams.get('employeeId') || '',
        priority: urlObj.searchParams.get('priority') || '',
        status: urlObj.searchParams.get('status') || '',
        view: urlObj.searchParams.get('view') || '',
      };
      const tasks = await store.listTasks(filters);
      return sendJson(res, 200, { tasks });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const title = sanitizeText(body.title, 200);
      const description = sanitizeText(body.description, 2000);
      const task_date = sanitizeText(body.task_date, 20);
      const deadline = sanitizeText(body.deadline, 20) || null;
      const priority = sanitizeText(body.priority || 'Medium', 20);
      const status = sanitizeText(body.status || 'Pending', 30);
      const assigned_employee_id = sanitizeText(body.assigned_employee_id, 80) || null;

      if (!title) return sendError(res, 400, 'Task title is required.');
      if (!task_date || !/^\d{4}-\d{2}-\d{2}$/.test(task_date)) {
        return sendError(res, 400, 'Valid task date (YYYY-MM-DD) is required.');
      }
      if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
        return sendError(res, 400, 'Deadline must be YYYY-MM-DD format.');
      }
      if (!TASK_PRIORITIES.includes(priority)) return sendError(res, 400, 'Invalid priority.');
      if (!TASK_STATUSES.includes(status)) return sendError(res, 400, 'Invalid status.');

      const created = await store.createTask({
        title,
        description,
        task_date,
        deadline,
        priority,
        status,
        assigned_employee_id,
      });
      return sendJson(res, 201, { success: true, task: created });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const targetId = sanitizeText(body.id || id, 80);
      if (!targetId) return sendError(res, 400, 'Missing task id.');

      const updates = {};
      if (body.title !== undefined) {
        const title = sanitizeText(body.title, 200);
        if (!title) return sendError(res, 400, 'Task title cannot be empty.');
        updates.title = title;
      }
      if (body.description !== undefined) updates.description = sanitizeText(body.description, 2000);
      if (body.task_date !== undefined) updates.task_date = sanitizeText(body.task_date, 20);
      if (body.deadline !== undefined) updates.deadline = sanitizeText(body.deadline, 20) || null;
      if (body.priority !== undefined) {
        if (!TASK_PRIORITIES.includes(body.priority)) return sendError(res, 400, 'Invalid priority.');
        updates.priority = body.priority;
      }
      if (body.status !== undefined) {
        if (!TASK_STATUSES.includes(body.status)) return sendError(res, 400, 'Invalid status.');
        updates.status = body.status;
      }
      if (body.assigned_employee_id !== undefined) {
        updates.assigned_employee_id = sanitizeText(body.assigned_employee_id, 80) || null;
      }

      const updated = await store.updateTask(targetId, updates);
      if (!updated) return sendError(res, 404, 'Task not found.');
      return sendJson(res, 200, { success: true, task: updated });
    }

    if (req.method === 'DELETE') {
      if (!id) return sendError(res, 400, 'Missing task id.');
      const deleted = await store.deleteTask(id);
      if (!deleted) return sendError(res, 404, 'Task not found.');
      return sendJson(res, 200, { success: true });
    }

    return sendError(res, 405, 'Method not allowed');
  } catch (err) {
    console.error('/api/admin/tasks error:', err);
    return sendError(res, err.statusCode || 500, err.message || 'Task operation failed.');
  }
};
