'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');
const { hashPassword } = require('./auth');
const { roundCurrency, toNumber, sanitizeFilename } = require('./validation');

const STORAGE_BUCKET = 'enquiry-attachments';

function isSupabaseConfigured() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function isLocalDevFallbackAllowed() {
  return (
    !process.env.VERCEL &&
    process.env.NODE_ENV !== 'production' &&
    process.env.ALLOW_LOCAL_DEV_STORE === 'true'
  );
}

function getStorageMode() {
  if (isSupabaseConfigured()) return 'supabase';
  if (isLocalDevFallbackAllowed()) return 'local';
  return 'unconfigured';
}

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
  }
  return _supabase;
}

// ---- Local Dev JSON Store (Only active when ALLOW_LOCAL_DEV_STORE=true locally) ----
const LOCAL_DATA_DIR = path.join(process.cwd(), 'data');
const LOCAL_DB_FILE = path.join(LOCAL_DATA_DIR, 'local-dev-db.json');
const LOCAL_UPLOADS_DIR = path.join(LOCAL_DATA_DIR, 'uploads');

function defaultLocalDb() {
  return {
    admin_users: [],
    employees: [],
    customer_enquiries: [],
    enquiry_attachments: [],
    internal_notes: [],
    daily_tasks: [],
    attendance_records: [],
    salary_slips: [],
    app_settings: [
      {
        key: 'company_profile',
        value: {
          company_name: 'Yuvraj Electricals',
          owner_name: 'Yuvraj Shelar',
          phone_primary: '9920124975',
          phone_secondary: '7738411135',
          email: 'yuvrajshelar45@gmail.com',
          tagline: 'Electrify your business with our expertise.',
        },
        updated_at: new Date().toISOString(),
      },
    ],
    counters: { employee_seq: 0 },
  };
}

function readLocalDb() {
  fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });
  fs.mkdirSync(LOCAL_UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(LOCAL_DB_FILE)) {
    const init = defaultLocalDb();
    fs.writeFileSync(LOCAL_DB_FILE, JSON.stringify(init, null, 2), 'utf8');
    return init;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(LOCAL_DB_FILE, 'utf8'));
    return { ...defaultLocalDb(), ...parsed };
  } catch {
    const init = defaultLocalDb();
    fs.writeFileSync(LOCAL_DB_FILE, JSON.stringify(init, null, 2), 'utf8');
    return init;
  }
}

function writeLocalDb(db) {
  fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });
  fs.writeFileSync(LOCAL_DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function ensureConfigured() {
  const mode = getStorageMode();
  if (mode === 'unconfigured') {
    const err = new Error(
      'Database and file storage are not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in environment variables.'
    );
    err.statusCode = 503;
    throw err;
  }
  return mode;
}

function generateEnquiryRef() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `YE-ENQ-${y}${m}${d}-${rand}`;
}

function formatEmployeeCode(num) {
  return `YE-EMP-${String(num).padStart(3, '0')}`;
}

// ============================================================
// ADMIN USERS
// ============================================================
async function findAdminByIdentifier(identifier) {
  const mode = ensureConfigured();
  const idLower = String(identifier || '').trim().toLowerCase();
  if (!idLower) return null;

  if (mode === 'supabase') {
    const sb = getSupabase();
    const { data, error } = await sb
      .from('admin_users')
      .select('*')
      .or(`username.ilike.${idLower},email.ilike.${idLower}`)
      .limit(1);
    if (error) throw error;
    return data && data[0] ? data[0] : null;
  }

  const db = readLocalDb();
  return (
    db.admin_users.find(
      u => u.username.toLowerCase() === idLower || u.email.toLowerCase() === idLower
    ) || null
  );
}

async function countAdmins() {
  const mode = ensureConfigured();
  if (mode === 'supabase') {
    const sb = getSupabase();
    const { count, error } = await sb
      .from('admin_users')
      .select('id', { count: 'exact', head: true });
    if (error) throw error;
    return count || 0;
  }
  return readLocalDb().admin_users.length;
}

async function bootstrapAdminFromEnvIfEmpty() {
  const count = await countAdmins();
  if (count > 0) return null;

  const envPassword = process.env.ADMIN_PASSWORD;
  if (!envPassword || envPassword.length < 6) {
    return null;
  }

  const username = (process.env.ADMIN_USERNAME || 'admin').trim();
  const email = (process.env.ADMIN_EMAIL || 'yuvrajshelar45@gmail.com').trim().toLowerCase();
  const fullName = (process.env.ADMIN_FULL_NAME || 'Yuvraj Shelar').trim();
  const passwordHash = hashPassword(envPassword);
  const now = new Date().toISOString();

  const mode = ensureConfigured();
  if (mode === 'supabase') {
    const sb = getSupabase();
    const { data, error } = await sb
      .from('admin_users')
      .insert({
        username,
        email,
        full_name: fullName,
        password_hash: passwordHash,
        role: 'admin',
        is_active: true,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const db = readLocalDb();
  const user = {
    id: crypto.randomUUID(),
    username,
    email,
    full_name: fullName,
    password_hash: passwordHash,
    role: 'admin',
    is_active: true,
    last_login_at: null,
    created_at: now,
    updated_at: now,
  };
  db.admin_users.push(user);
  writeLocalDb(db);
  return user;
}

async function updateAdminLoginTimestamp(adminId) {
  const mode = ensureConfigured();
  const now = new Date().toISOString();
  if (mode === 'supabase') {
    await getSupabase()
      .from('admin_users')
      .update({ last_login_at: now, updated_at: now })
      .eq('id', adminId);
    return;
  }
  const db = readLocalDb();
  const u = db.admin_users.find(x => x.id === adminId);
  if (u) {
    u.last_login_at = now;
    u.updated_at = now;
    writeLocalDb(db);
  }
}

async function getAdminById(adminId) {
  const mode = ensureConfigured();
  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('admin_users')
      .select('*')
      .eq('id', adminId)
      .single();
    if (error) return null;
    return data;
  }
  return readLocalDb().admin_users.find(u => u.id === adminId) || null;
}

async function updateAdminPassword(adminId, newPassword) {
  const mode = ensureConfigured();
  const passwordHash = hashPassword(newPassword);
  const now = new Date().toISOString();
  if (mode === 'supabase') {
    const { error } = await getSupabase()
      .from('admin_users')
      .update({ password_hash: passwordHash, updated_at: now })
      .eq('id', adminId);
    if (error) throw error;
    return;
  }
  const db = readLocalDb();
  const u = db.admin_users.find(x => x.id === adminId);
  if (u) {
    u.password_hash = passwordHash;
    u.updated_at = now;
    writeLocalDb(db);
  }
}

// ============================================================
// CUSTOMER ENQUIRIES + ATTACHMENTS + INTERNAL NOTES
// ============================================================
async function createEnquiry(payload) {
  const mode = ensureConfigured();
  const now = new Date().toISOString();
  const row = {
    enquiry_ref: generateEnquiryRef(),
    customer_name: payload.customer_name,
    company_name: payload.company_name || null,
    phone_number: payload.phone_number,
    email: payload.email || null,
    requested_service: payload.requested_service,
    panel_type: payload.panel_type || null,
    quantity: payload.quantity || null,
    preferred_contact: payload.preferred_contact || 'WhatsApp',
    project_description: payload.project_description,
    communication_source: payload.communication_source || 'Website',
    status: payload.status || 'New',
    assigned_employee_id: payload.assigned_employee_id || null,
    created_at: now,
    updated_at: now,
  };

  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('customer_enquiries')
      .insert(row)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const db = readLocalDb();
  const created = { id: crypto.randomUUID(), ...row };
  db.customer_enquiries.unshift(created);
  writeLocalDb(db);
  return created;
}

async function getEnquiryById(id) {
  const mode = ensureConfigured();
  if (mode === 'supabase') {
    const sb = getSupabase();
    const { data: enquiry, error } = await sb
      .from('customer_enquiries')
      .select('*')
      .eq('id', id)
      .single();
    if (error || !enquiry) return null;

    const [{ data: attachments }, { data: notes }] = await Promise.all([
      sb.from('enquiry_attachments').select('*').eq('enquiry_id', id).order('created_at', { ascending: true }),
      sb.from('internal_notes').select('*').eq('enquiry_id', id).order('created_at', { ascending: false }),
    ]);

    return {
      ...enquiry,
      attachments: attachments || [],
      notes: notes || [],
    };
  }

  const db = readLocalDb();
  const enquiry = db.customer_enquiries.find(e => e.id === id);
  if (!enquiry) return null;
  return {
    ...enquiry,
    attachments: db.enquiry_attachments.filter(a => a.enquiry_id === id),
    notes: db.internal_notes
      .filter(n => n.enquiry_id === id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at)),
  };
}

async function listEnquiries(filters = {}) {
  const mode = ensureConfigured();
  let enquiries = [];
  let attachments = [];
  let notes = [];
  let employees = [];

  if (mode === 'supabase') {
    const sb = getSupabase();
    let query = sb.from('customer_enquiries').select('*').order('created_at', { ascending: false });
    if (filters.service) query = query.eq('requested_service', filters.service);
    if (filters.status) query = query.eq('status', filters.status);
    if (filters.source) query = query.eq('communication_source', filters.source);
    const { data, error } = await query;
    if (error) throw error;
    enquiries = data || [];

    const [attRes, noteRes, empRes] = await Promise.all([
      sb.from('enquiry_attachments').select('*').order('created_at', { ascending: true }),
      sb.from('internal_notes').select('*').order('created_at', { ascending: false }),
      sb.from('employees').select('id, employee_code, name, job_role'),
    ]);
    attachments = attRes.data || [];
    notes = noteRes.data || [];
    employees = empRes.data || [];
  } else {
    const db = readLocalDb();
    enquiries = [...db.customer_enquiries].sort((a, b) => b.created_at.localeCompare(a.created_at));
    attachments = db.enquiry_attachments;
    notes = [...db.internal_notes].sort((a, b) => b.created_at.localeCompare(a.created_at));
    employees = db.employees;
  }

  const empMap = new Map(employees.map(e => [e.id, e]));

  // Apply uniform JS filtering for search, date, service, status, source
  let filtered = enquiries;
  if (filters.service) {
    filtered = filtered.filter(e => e.requested_service === filters.service);
  }
  if (filters.status) {
    filtered = filtered.filter(e => e.status === filters.status);
  }
  if (filters.source) {
    filtered = filtered.filter(e => e.communication_source === filters.source);
  }
  if (filters.date) {
    filtered = filtered.filter(e => String(e.created_at).slice(0, 10) === filters.date);
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    filtered = filtered.filter(e =>
      [
        e.enquiry_ref,
        e.customer_name,
        e.company_name,
        e.phone_number,
        e.email,
        e.requested_service,
        e.project_description,
      ]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(q))
    );
  }

  return filtered.map(e => ({
    ...e,
    assigned_employee: e.assigned_employee_id ? empMap.get(e.assigned_employee_id) || null : null,
    attachments: attachments.filter(a => a.enquiry_id === e.id),
    notes: notes.filter(n => n.enquiry_id === e.id),
  }));
}

async function updateEnquiry(id, updates) {
  const mode = ensureConfigured();
  const allowed = {};
  const fields = [
    'customer_name',
    'company_name',
    'phone_number',
    'email',
    'requested_service',
    'panel_type',
    'quantity',
    'preferred_contact',
    'project_description',
    'communication_source',
    'status',
    'assigned_employee_id',
  ];
  fields.forEach(f => {
    if (Object.prototype.hasOwnProperty.call(updates, f)) {
      allowed[f] = updates[f] === '' ? null : updates[f];
    }
  });
  allowed.updated_at = new Date().toISOString();

  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('customer_enquiries')
      .update(allowed)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const db = readLocalDb();
  const idx = db.customer_enquiries.findIndex(e => e.id === id);
  if (idx === -1) return null;
  db.customer_enquiries[idx] = { ...db.customer_enquiries[idx], ...allowed };
  writeLocalDb(db);
  return db.customer_enquiries[idx];
}

async function deleteEnquiry(id) {
  const mode = ensureConfigured();
  const existing = await getEnquiryById(id);
  if (!existing) return false;

  if (mode === 'supabase') {
    const sb = getSupabase();
    if (existing.attachments && existing.attachments.length > 0) {
      const paths = existing.attachments.map(a => a.storage_path).filter(Boolean);
      if (paths.length > 0) {
        await sb.storage.from(STORAGE_BUCKET).remove(paths);
      }
    }
    const { error } = await sb.from('customer_enquiries').delete().eq('id', id);
    if (error) throw error;
    return true;
  }

  const db = readLocalDb();
  existing.attachments.forEach(a => {
    const fullPath = path.join(LOCAL_UPLOADS_DIR, a.storage_path);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  });
  db.customer_enquiries = db.customer_enquiries.filter(e => e.id !== id);
  db.enquiry_attachments = db.enquiry_attachments.filter(a => a.enquiry_id !== id);
  db.internal_notes = db.internal_notes.filter(n => n.enquiry_id !== id);
  writeLocalDb(db);
  return true;
}

async function addEnquiryNote(enquiryId, noteText, authorName = 'Admin') {
  const mode = ensureConfigured();
  const row = {
    enquiry_id: enquiryId,
    author_name: authorName,
    note_text: noteText,
    created_at: new Date().toISOString(),
  };

  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('internal_notes')
      .insert(row)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const db = readLocalDb();
  const created = { id: crypto.randomUUID(), ...row };
  db.internal_notes.unshift(created);
  writeLocalDb(db);
  return created;
}

async function saveEnquiryAttachment({ enquiryId, originalFilename, mimeType, buffer }) {
  const mode = ensureConfigured();
  const safeName = sanitizeFilename(originalFilename);
  const uniqueKey = `${enquiryId}/${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeName}`;
  const now = new Date().toISOString();

  if (mode === 'supabase') {
    const sb = getSupabase();
    const { error: uploadErr } = await sb.storage
      .from(STORAGE_BUCKET)
      .upload(uniqueKey, buffer, {
        contentType: mimeType || 'application/octet-stream',
        upsert: false,
      });
    if (uploadErr) throw uploadErr;

    const { data, error: dbErr } = await sb
      .from('enquiry_attachments')
      .insert({
        enquiry_id: enquiryId,
        original_filename: originalFilename,
        mime_type: mimeType || 'application/octet-stream',
        file_size: buffer.length,
        storage_path: uniqueKey,
        created_at: now,
      })
      .select()
      .single();
    if (dbErr) {
      await sb.storage.from(STORAGE_BUCKET).remove([uniqueKey]);
      throw dbErr;
    }
    return data;
  }

  const targetPath = path.join(LOCAL_UPLOADS_DIR, uniqueKey);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, buffer);

  const db = readLocalDb();
  const att = {
    id: crypto.randomUUID(),
    enquiry_id: enquiryId,
    original_filename: originalFilename,
    mime_type: mimeType || 'application/octet-stream',
    file_size: buffer.length,
    storage_path: uniqueKey,
    created_at: now,
  };
  db.enquiry_attachments.push(att);
  writeLocalDb(db);
  return att;
}

async function countEnquiryAttachments(enquiryId) {
  const mode = ensureConfigured();
  if (mode === 'supabase') {
    const { count, error } = await getSupabase()
      .from('enquiry_attachments')
      .select('id', { count: 'exact', head: true })
      .eq('enquiry_id', enquiryId);
    if (error) throw error;
    return count || 0;
  }
  return readLocalDb().enquiry_attachments.filter(a => a.enquiry_id === enquiryId).length;
}

async function getAttachmentWithBuffer(attachmentId) {
  const mode = ensureConfigured();
  if (mode === 'supabase') {
    const sb = getSupabase();
    const { data: meta, error } = await sb
      .from('enquiry_attachments')
      .select('*')
      .eq('id', attachmentId)
      .single();
    if (error || !meta) return null;

    const { data: blob, error: dlErr } = await sb.storage
      .from(STORAGE_BUCKET)
      .download(meta.storage_path);
    if (dlErr || !blob) throw dlErr || new Error('File not found in storage');

    const arrayBuffer = await blob.arrayBuffer();
    return { meta, buffer: Buffer.from(arrayBuffer) };
  }

  const db = readLocalDb();
  const meta = db.enquiry_attachments.find(a => a.id === attachmentId);
  if (!meta) return null;
  const fullPath = path.join(LOCAL_UPLOADS_DIR, meta.storage_path);
  if (!fs.existsSync(fullPath)) return null;
  return { meta, buffer: fs.readFileSync(fullPath) };
}

// ============================================================
// DAILY TASKS
// ============================================================
async function listTasks(filters = {}) {
  const mode = ensureConfigured();
  let tasks = [];
  let employees = [];

  if (mode === 'supabase') {
    const sb = getSupabase();
    const [taskRes, empRes] = await Promise.all([
      sb.from('daily_tasks').select('*').order('task_date', { ascending: true }).order('created_at', { ascending: false }),
      sb.from('employees').select('id, employee_code, name, job_role, status'),
    ]);
    if (taskRes.error) throw taskRes.error;
    tasks = taskRes.data || [];
    employees = empRes.data || [];
  } else {
    const db = readLocalDb();
    tasks = [...db.daily_tasks].sort((a, b) => String(a.task_date).localeCompare(String(b.task_date)));
    employees = db.employees;
  }

  const empMap = new Map(employees.map(e => [e.id, e]));
  const todayStr = new Date().toISOString().slice(0, 10);

  let filtered = tasks;
  if (filters.date) filtered = filtered.filter(t => t.task_date === filters.date);
  if (filters.employeeId) filtered = filtered.filter(t => t.assigned_employee_id === filters.employeeId);
  if (filters.priority) filtered = filtered.filter(t => t.priority === filters.priority);
  if (filters.status) filtered = filtered.filter(t => t.status === filters.status);
  if (filters.view === 'today') {
    filtered = filtered.filter(t => t.task_date === todayStr && t.status !== 'Completed');
  } else if (filters.view === 'upcoming') {
    filtered = filtered.filter(t => t.task_date > todayStr && t.status !== 'Completed');
  } else if (filters.view === 'overdue') {
    filtered = filtered.filter(
      t => t.status !== 'Completed' && ((t.deadline && t.deadline < todayStr) || t.task_date < todayStr)
    );
  } else if (filters.view === 'completed') {
    filtered = filtered.filter(t => t.status === 'Completed');
  }

  return filtered.map(t => ({
    ...t,
    assigned_employee: t.assigned_employee_id ? empMap.get(t.assigned_employee_id) || null : null,
  }));
}

async function createTask(payload) {
  const mode = ensureConfigured();
  const now = new Date().toISOString();
  const row = {
    title: payload.title,
    description: payload.description || null,
    task_date: payload.task_date,
    deadline: payload.deadline || null,
    priority: payload.priority || 'Medium',
    status: payload.status || 'Pending',
    assigned_employee_id: payload.assigned_employee_id || null,
    created_at: now,
    updated_at: now,
  };

  if (mode === 'supabase') {
    const { data, error } = await getSupabase().from('daily_tasks').insert(row).select().single();
    if (error) throw error;
    return data;
  }

  const db = readLocalDb();
  const created = { id: crypto.randomUUID(), ...row };
  db.daily_tasks.unshift(created);
  writeLocalDb(db);
  return created;
}

async function updateTask(id, updates) {
  const mode = ensureConfigured();
  const allowed = {};
  ['title', 'description', 'task_date', 'deadline', 'priority', 'status', 'assigned_employee_id'].forEach(f => {
    if (Object.prototype.hasOwnProperty.call(updates, f)) {
      allowed[f] = updates[f] === '' ? null : updates[f];
    }
  });
  allowed.updated_at = new Date().toISOString();

  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('daily_tasks')
      .update(allowed)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const db = readLocalDb();
  const idx = db.daily_tasks.findIndex(t => t.id === id);
  if (idx === -1) return null;
  db.daily_tasks[idx] = { ...db.daily_tasks[idx], ...allowed };
  writeLocalDb(db);
  return db.daily_tasks[idx];
}

async function deleteTask(id) {
  const mode = ensureConfigured();
  if (mode === 'supabase') {
    const { error } = await getSupabase().from('daily_tasks').delete().eq('id', id);
    if (error) throw error;
    return true;
  }
  const db = readLocalDb();
  const before = db.daily_tasks.length;
  db.daily_tasks = db.daily_tasks.filter(t => t.id !== id);
  writeLocalDb(db);
  return db.daily_tasks.length < before;
}

// ============================================================
// EMPLOYEES & ATTENDANCE
// ============================================================
async function generateNextEmployeeCode() {
  const mode = ensureConfigured();
  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('employees')
      .select('employee_code')
      .order('created_at', { ascending: false });
    if (error) throw error;
    let maxNum = 0;
    (data || []).forEach(r => {
      const m = /^YE-EMP-(\d+)$/.exec(r.employee_code || '');
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    });
    return formatEmployeeCode(maxNum + 1);
  }
  const db = readLocalDb();
  let maxNum = db.counters.employee_seq || 0;
  db.employees.forEach(r => {
    const m = /^YE-EMP-(\d+)$/.exec(r.employee_code || '');
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  });
  db.counters.employee_seq = maxNum + 1;
  writeLocalDb(db);
  return formatEmployeeCode(maxNum + 1);
}

async function listEmployees(filters = {}) {
  const mode = ensureConfigured();
  let employees = [];
  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('employees')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    employees = data || [];
  } else {
    employees = [...readLocalDb().employees].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  if (filters.status) {
    employees = employees.filter(e => e.status === filters.status);
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    employees = employees.filter(e =>
      [e.employee_code, e.name, e.email, e.contact_number, e.job_role]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(q))
    );
  }
  return employees;
}

async function createEmployee(payload) {
  const mode = ensureConfigured();
  const employeeCode = await generateNextEmployeeCode();
  const now = new Date().toISOString();
  const row = {
    employee_code: employeeCode,
    name: payload.name,
    age: payload.age ? parseInt(payload.age, 10) : null,
    email: payload.email || null,
    contact_number: payload.contact_number,
    job_role: payload.job_role,
    joining_date: payload.joining_date,
    monthly_basic_salary: roundCurrency(payload.monthly_basic_salary),
    travelling_allowance: roundCurrency(payload.travelling_allowance),
    working_hours_per_day: toNumber(payload.working_hours_per_day, 8),
    overtime_wages_per_hour: roundCurrency(payload.overtime_wages_per_hour),
    status: payload.status || 'Active',
    created_at: now,
    updated_at: now,
  };

  if (mode === 'supabase') {
    const { data, error } = await getSupabase().from('employees').insert(row).select().single();
    if (error) throw error;
    return data;
  }

  const db = readLocalDb();
  const created = { id: crypto.randomUUID(), ...row };
  db.employees.unshift(created);
  writeLocalDb(db);
  return created;
}

async function updateEmployee(id, updates) {
  const mode = ensureConfigured();
  const allowed = {};
  const textFields = ['name', 'email', 'contact_number', 'job_role', 'joining_date', 'status'];
  textFields.forEach(f => {
    if (Object.prototype.hasOwnProperty.call(updates, f)) {
      allowed[f] = updates[f] === '' ? null : updates[f];
    }
  });
  if (Object.prototype.hasOwnProperty.call(updates, 'age')) {
    allowed.age = updates.age ? parseInt(updates.age, 10) : null;
  }
  ['monthly_basic_salary', 'travelling_allowance', 'overtime_wages_per_hour'].forEach(f => {
    if (Object.prototype.hasOwnProperty.call(updates, f)) {
      allowed[f] = roundCurrency(updates[f]);
    }
  });
  if (Object.prototype.hasOwnProperty.call(updates, 'working_hours_per_day')) {
    allowed.working_hours_per_day = toNumber(updates.working_hours_per_day, 8);
  }
  allowed.updated_at = new Date().toISOString();

  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('employees')
      .update(allowed)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const db = readLocalDb();
  const idx = db.employees.findIndex(e => e.id === id);
  if (idx === -1) return null;
  db.employees[idx] = { ...db.employees[idx], ...allowed };
  writeLocalDb(db);
  return db.employees[idx];
}

async function deleteEmployee(id) {
  const mode = ensureConfigured();
  if (mode === 'supabase') {
    const { error } = await getSupabase().from('employees').delete().eq('id', id);
    if (error) throw error;
    return true;
  }
  const db = readLocalDb();
  const before = db.employees.length;
  db.employees = db.employees.filter(e => e.id !== id);
  db.attendance_records = db.attendance_records.filter(a => a.employee_id !== id);
  db.salary_slips = db.salary_slips.filter(s => s.employee_id !== id);
  db.daily_tasks = db.daily_tasks.map(t =>
    t.assigned_employee_id === id ? { ...t, assigned_employee_id: null } : t
  );
  writeLocalDb(db);
  return db.employees.length < before;
}

async function getEmployeeProfile(id) {
  const mode = ensureConfigured();
  let employee = null;
  let tasks = [];
  let attendance = [];
  let salarySlips = [];

  if (mode === 'supabase') {
    const sb = getSupabase();
    const { data: emp, error } = await sb.from('employees').select('*').eq('id', id).single();
    if (error || !emp) return null;
    employee = emp;
    const [tRes, aRes, sRes] = await Promise.all([
      sb.from('daily_tasks').select('*').eq('assigned_employee_id', id).order('task_date', { ascending: false }),
      sb.from('attendance_records').select('*').eq('employee_id', id).order('year', { ascending: false }).order('month', { ascending: false }),
      sb.from('salary_slips').select('*').eq('employee_id', id).order('salary_year', { ascending: false }).order('salary_month', { ascending: false }),
    ]);
    tasks = tRes.data || [];
    attendance = aRes.data || [];
    salarySlips = sRes.data || [];
  } else {
    const db = readLocalDb();
    employee = db.employees.find(e => e.id === id) || null;
    if (!employee) return null;
    tasks = db.daily_tasks.filter(t => t.assigned_employee_id === id);
    attendance = db.attendance_records
      .filter(a => a.employee_id === id)
      .sort((a, b) => (b.year - a.year) || (b.month - a.month));
    salarySlips = db.salary_slips
      .filter(s => s.employee_id === id)
      .sort((a, b) => (b.salary_year - a.salary_year) || (b.salary_month - a.salary_month));
  }

  return {
    employee,
    tasks,
    taskStats: {
      total: tasks.length,
      completed: tasks.filter(t => t.status === 'Completed').length,
      pending: tasks.filter(t => t.status !== 'Completed').length,
    },
    attendance,
    salarySlips,
  };
}

async function upsertAttendanceRecord(payload) {
  const mode = ensureConfigured();
  const empProfile = await getEmployeeProfile(payload.employee_id);
  if (!empProfile || !empProfile.employee) {
    const err = new Error('Employee not found.');
    err.statusCode = 404;
    throw err;
  }
  const emp = empProfile.employee;
  const month = parseInt(payload.month, 10);
  const year = parseInt(payload.year, 10);
  const overtimeHours = roundCurrency(payload.overtime_hours);
  const overtimeRate = roundCurrency(emp.overtime_wages_per_hour);
  const overtimePayment = roundCurrency(overtimeHours * overtimeRate);
  const travellingAllowance =
    payload.travelling_allowance !== undefined && payload.travelling_allowance !== ''
      ? roundCurrency(payload.travelling_allowance)
      : roundCurrency(emp.travelling_allowance);
  const deductions = roundCurrency(payload.deductions);
  const otherAllowances = roundCurrency(payload.other_allowances);
  const now = new Date().toISOString();

  const row = {
    employee_id: emp.id,
    month,
    year,
    total_working_days: toNumber(payload.total_working_days, 0),
    actual_working_hours: toNumber(payload.actual_working_hours, 0),
    overtime_hours: overtimeHours,
    overtime_rate: overtimeRate,
    overtime_payment: overtimePayment,
    travelling_allowance: travellingAllowance,
    other_allowances: otherAllowances,
    deductions,
    notes: payload.notes || null,
    updated_at: now,
  };

  if (mode === 'supabase') {
    const sb = getSupabase();
    const { data, error } = await sb
      .from('attendance_records')
      .upsert({ ...row, created_at: now }, { onConflict: 'employee_id,month,year' })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const db = readLocalDb();
  const idx = db.attendance_records.findIndex(
    a => a.employee_id === emp.id && a.month === month && a.year === year
  );
  if (idx >= 0) {
    db.attendance_records[idx] = { ...db.attendance_records[idx], ...row };
    writeLocalDb(db);
    return db.attendance_records[idx];
  }
  const created = { id: crypto.randomUUID(), created_at: now, ...row };
  db.attendance_records.unshift(created);
  writeLocalDb(db);
  return created;
}

async function getAttendanceRecord(employeeId, month, year) {
  const mode = ensureConfigured();
  const m = parseInt(month, 10);
  const y = parseInt(year, 10);
  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('attendance_records')
      .select('*')
      .eq('employee_id', employeeId)
      .eq('month', m)
      .eq('year', y)
      .maybeSingle();
    if (error) throw error;
    return data || null;
  }
  return (
    readLocalDb().attendance_records.find(
      a => a.employee_id === employeeId && a.month === m && a.year === y
    ) || null
  );
}

// ============================================================
// SALARY SLIPS
// ============================================================
async function listSalarySlips(filters = {}) {
  const mode = ensureConfigured();
  let slips = [];
  if (mode === 'supabase') {
    let query = getSupabase()
      .from('salary_slips')
      .select('*')
      .order('salary_year', { ascending: false })
      .order('salary_month', { ascending: false })
      .order('created_at', { ascending: false });
    if (filters.employeeId) query = query.eq('employee_id', filters.employeeId);
    if (filters.month) query = query.eq('salary_month', parseInt(filters.month, 10));
    if (filters.year) query = query.eq('salary_year', parseInt(filters.year, 10));
    const { data, error } = await query;
    if (error) throw error;
    slips = data || [];
  } else {
    slips = [...readLocalDb().salary_slips].sort(
      (a, b) => (b.salary_year - a.salary_year) || (b.salary_month - a.salary_month) || b.created_at.localeCompare(a.created_at)
    );
    if (filters.employeeId) slips = slips.filter(s => s.employee_id === filters.employeeId);
    if (filters.month) slips = slips.filter(s => s.salary_month === parseInt(filters.month, 10));
    if (filters.year) slips = slips.filter(s => s.salary_year === parseInt(filters.year, 10));
  }
  return slips;
}

async function getSalarySlipById(id) {
  const mode = ensureConfigured();
  if (mode === 'supabase') {
    const { data, error } = await getSupabase().from('salary_slips').select('*').eq('id', id).single();
    if (error) return null;
    return data;
  }
  return readLocalDb().salary_slips.find(s => s.id === id) || null;
}

async function getExistingSalarySlip(employeeId, month, year) {
  const mode = ensureConfigured();
  const m = parseInt(month, 10);
  const y = parseInt(year, 10);
  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('salary_slips')
      .select('*')
      .eq('employee_id', employeeId)
      .eq('salary_month', m)
      .eq('salary_year', y)
      .maybeSingle();
    if (error) throw error;
    return data || null;
  }
  return (
    readLocalDb().salary_slips.find(
      s => s.employee_id === employeeId && s.salary_month === m && s.salary_year === y
    ) || null
  );
}

async function generateOrUpdateSalarySlip(payload) {
  const mode = ensureConfigured();
  const empProfile = await getEmployeeProfile(payload.employee_id);
  if (!empProfile || !empProfile.employee) {
    const err = new Error('Employee not found.');
    err.statusCode = 404;
    throw err;
  }
  const emp = empProfile.employee;
  const month = parseInt(payload.salary_month, 10);
  const year = parseInt(payload.salary_year, 10);

  const existing = await getExistingSalarySlip(emp.id, month, year);
  if (existing && !payload.confirmOverwrite) {
    const err = new Error(
      `A salary slip already exists for ${emp.name} for ${String(month).padStart(2, '0')}/${year}. Confirm overwrite to regenerate.`
    );
    err.statusCode = 409;
    err.code = 'DUPLICATE_SALARY_SLIP';
    err.existingSlip = existing;
    throw err;
  }

  const attendance = await getAttendanceRecord(emp.id, month, year);

  const basicSalary = roundCurrency(emp.monthly_basic_salary);
  const travellingAllowance = attendance
    ? roundCurrency(attendance.travelling_allowance)
    : roundCurrency(emp.travelling_allowance);
  const overtimeHours = attendance ? roundCurrency(attendance.overtime_hours) : 0;
  const overtimeWagesPerHour = roundCurrency(emp.overtime_wages_per_hour);
  const totalOvertimePayment = roundCurrency(overtimeHours * overtimeWagesPerHour);
  const otherAllowances =
    payload.other_allowances !== undefined && payload.other_allowances !== ''
      ? roundCurrency(payload.other_allowances)
      : attendance
        ? roundCurrency(attendance.other_allowances)
        : 0;
  const deductions =
    payload.deductions !== undefined && payload.deductions !== ''
      ? roundCurrency(payload.deductions)
      : attendance
        ? roundCurrency(attendance.deductions)
        : 0;

  const netSalary = roundCurrency(
    basicSalary + travellingAllowance + totalOvertimePayment + otherAllowances - deductions
  );

  const slipNumber =
    existing?.slip_number ||
    `YE-SLIP-${year}${String(month).padStart(2, '0')}-${emp.employee_code.replace('YE-', '')}`;
  const now = new Date().toISOString();

  const row = {
    slip_number: slipNumber,
    employee_id: emp.id,
    salary_month: month,
    salary_year: year,
    employee_code: emp.employee_code,
    employee_name: emp.name,
    employee_email: emp.email || null,
    job_role: emp.job_role,
    basic_salary: basicSalary,
    travelling_allowance: travellingAllowance,
    overtime_hours: overtimeHours,
    overtime_wages_per_hour: overtimeWagesPerHour,
    total_overtime_payment: totalOvertimePayment,
    other_allowances: otherAllowances,
    deductions,
    net_salary: netSalary,
    total_working_days: attendance ? toNumber(attendance.total_working_days, 0) : 0,
    actual_working_hours: attendance ? toNumber(attendance.actual_working_hours, 0) : 0,
    generated_by: payload.generated_by || 'Admin',
    updated_at: now,
  };

  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('salary_slips')
      .upsert({ ...row, created_at: existing?.created_at || now }, { onConflict: 'employee_id,salary_month,salary_year' })
      .select()
      .single();
    if (error) throw error;
    return { slip: data, usedAttendanceRecord: Boolean(attendance) };
  }

  const db = readLocalDb();
  const idx = db.salary_slips.findIndex(
    s => s.employee_id === emp.id && s.salary_month === month && s.salary_year === year
  );
  if (idx >= 0) {
    db.salary_slips[idx] = { ...db.salary_slips[idx], ...row };
    writeLocalDb(db);
    return { slip: db.salary_slips[idx], usedAttendanceRecord: Boolean(attendance) };
  }
  const created = { id: crypto.randomUUID(), created_at: now, ...row };
  db.salary_slips.unshift(created);
  writeLocalDb(db);
  return { slip: created, usedAttendanceRecord: Boolean(attendance) };
}

async function deleteSalarySlip(id) {
  const mode = ensureConfigured();
  if (mode === 'supabase') {
    const { error } = await getSupabase().from('salary_slips').delete().eq('id', id);
    if (error) throw error;
    return true;
  }
  const db = readLocalDb();
  const before = db.salary_slips.length;
  db.salary_slips = db.salary_slips.filter(s => s.id !== id);
  writeLocalDb(db);
  return db.salary_slips.length < before;
}

// ============================================================
// DASHBOARD & SETTINGS
// ============================================================
async function getDashboardStats() {
  const [enquiries, employees, tasks] = await Promise.all([
    listEnquiries({}),
    listEmployees({}),
    listTasks({}),
  ]);

  const todayStr = new Date().toISOString().slice(0, 10);

  const totalEnquiries = enquiries.length;
  const newEnquiries = enquiries.filter(e => e.status === 'New').length;
  const pendingEnquiries = enquiries.filter(e =>
    ['New', 'Contacted', 'Quotation Sent', 'In Progress'].includes(e.status)
  ).length;
  const completedEnquiries = enquiries.filter(e => e.status === 'Completed').length;

  const totalEmployees = employees.length;
  const activeEmployees = employees.filter(e => e.status === 'Active').length;
  const todaysTasks = tasks.filter(t => t.task_date === todayStr).length;
  const pendingTasks = tasks.filter(t => t.status !== 'Completed').length;

  // Service Requirement Analysis from actual enquiry records
  const serviceMap = new Map();
  enquiries.forEach(e => {
    const svc = e.requested_service || 'Other Electrical Services';
    if (!serviceMap.has(svc)) {
      serviceMap.set(svc, { service: svc, total: 0, pending: 0, completed: 0 });
    }
    const item = serviceMap.get(svc);
    item.total += 1;
    if (e.status === 'Completed') {
      item.completed += 1;
    } else if (e.status !== 'Cancelled') {
      item.pending += 1;
    }
  });

  const serviceAnalysis = Array.from(serviceMap.values()).sort((a, b) => b.total - a.total);

  return {
    summary: {
      totalEnquiries,
      newEnquiries,
      pendingEnquiries,
      completedEnquiries,
      totalEmployees,
      activeEmployees,
      todaysTasks,
      pendingTasks,
    },
    recentEnquiries: enquiries.slice(0, 6),
    todaysTaskList: tasks.filter(t => t.task_date === todayStr).slice(0, 8),
    overdueTaskCount: tasks.filter(
      t => t.status !== 'Completed' && ((t.deadline && t.deadline < todayStr) || t.task_date < todayStr)
    ).length,
    serviceAnalysis,
  };
}

async function getSettings() {
  const mode = ensureConfigured();
  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('app_settings')
      .select('*')
      .eq('key', 'company_profile')
      .maybeSingle();
    if (error) throw error;
    return (
      data?.value || {
        company_name: 'Yuvraj Electricals',
        owner_name: 'Yuvraj Shelar',
        phone_primary: '9920124975',
        phone_secondary: '7738411135',
        email: 'yuvrajshelar45@gmail.com',
        tagline: 'Electrify your business with our expertise.',
      }
    );
  }
  const db = readLocalDb();
  const row = db.app_settings.find(s => s.key === 'company_profile');
  return row ? row.value : {};
}

async function updateSettings(value) {
  const mode = ensureConfigured();
  const now = new Date().toISOString();
  if (mode === 'supabase') {
    const { data, error } = await getSupabase()
      .from('app_settings')
      .upsert({ key: 'company_profile', value, updated_at: now }, { onConflict: 'key' })
      .select()
      .single();
    if (error) throw error;
    return data.value;
  }
  const db = readLocalDb();
  const idx = db.app_settings.findIndex(s => s.key === 'company_profile');
  if (idx >= 0) {
    db.app_settings[idx] = { key: 'company_profile', value, updated_at: now };
  } else {
    db.app_settings.push({ key: 'company_profile', value, updated_at: now });
  }
  writeLocalDb(db);
  return value;
}

module.exports = {
  getStorageMode,
  isSupabaseConfigured,
  findAdminByIdentifier,
  bootstrapAdminFromEnvIfEmpty,
  updateAdminLoginTimestamp,
  getAdminById,
  updateAdminPassword,
  createEnquiry,
  getEnquiryById,
  listEnquiries,
  updateEnquiry,
  deleteEnquiry,
  addEnquiryNote,
  saveEnquiryAttachment,
  countEnquiryAttachments,
  getAttachmentWithBuffer,
  listTasks,
  createTask,
  updateTask,
  deleteTask,
  listEmployees,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  getEmployeeProfile,
  upsertAttendanceRecord,
  getAttendanceRecord,
  listSalarySlips,
  getSalarySlipById,
  generateOrUpdateSalarySlip,
  deleteSalarySlip,
  getDashboardStats,
  getSettings,
  updateSettings,
};
