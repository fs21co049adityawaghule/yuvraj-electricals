'use strict';

(function () {
  const MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  const SERVICES = [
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

  const ENQ_STATUSES = ['New', 'Contacted', 'Quotation Sent', 'In Progress', 'Completed', 'Cancelled'];
  const SOURCES = ['Website', 'Phone', 'WhatsApp', 'Email'];

  const state = {
    admin: null,
    activeSection: 'dashboard',
    employees: [],
    enquiries: [],
    tasks: [],
    slips: [],
    taskView: '',
    currentProfileId: null,
    settings: null,
  };

  // ---- Helpers ----
  const $ = id => document.getElementById(id);

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function inr(num) {
    return '₹' + Number(num || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return esc(iso);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function statusBadgeClass(status) {
    switch (status) {
      case 'New': return 'badge-blue';
      case 'Contacted':
      case 'Quotation Sent':
      case 'In Progress':
      case 'Pending':
      case 'Medium': return 'badge-amber';
      case 'Completed':
      case 'Active':
      case 'Low': return 'badge-green';
      case 'Cancelled':
      case 'Inactive':
      case 'High': return 'badge-red';
      default: return 'badge-gray';
    }
  }

  function waPhone(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length === 10) return '91' + digits;
    return digits;
  }

  let toastTimer = null;
  function showToast(msg, isError = false) {
    const el = $('toastBanner');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('error', isError);
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 4500);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: {
        ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !url.includes('/api/admin/auth')) {
      showLogin();
      throw new Error(data.error || 'Session expired. Please log in again.');
    }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  // ---- Modal Helpers ----
  function openModal(title, htmlContent) {
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = htmlContent;
    $('modalOverlay').hidden = false;
  }
  function closeModal() {
    $('modalOverlay').hidden = true;
    $('modalBody').innerHTML = '';
  }
  $('modalCloseBtn').addEventListener('click', closeModal);
  $('modalOverlay').addEventListener('click', e => {
    if (e.target === $('modalOverlay')) closeModal();
  });

  // ---- Auth Flow ----
  function showLogin() {
    state.admin = null;
    $('adminShell').hidden = true;
    $('loginView').hidden = false;
  }

  function showShell(admin) {
    state.admin = admin;
    $('loginView').hidden = true;
    $('adminShell').hidden = false;
    $('topbarMeta').textContent = `Yuvraj Electricals • Signed in as ${admin.full_name || admin.username} (${admin.email})`;
  }

  async function checkSession() {
    try {
      const data = await api('/api/admin/auth');
      if (data.authenticated && data.admin) {
        showShell(data.admin);
        await initAdminData();
      } else {
        showLogin();
      }
    } catch {
      showLogin();
    }
  }

  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = $('loginError');
    errEl.hidden = true;
    const btn = $('loginSubmitBtn');
    btn.disabled = true;
    btn.textContent = 'Signing in...';
    try {
      const res = await api('/api/admin/auth', {
        method: 'POST',
        body: JSON.stringify({
          action: 'login',
          identifier: $('loginIdentifier').value.trim(),
          password: $('loginPassword').value,
        }),
      });
      $('loginPassword').value = '';
      showShell(res.admin);
      await initAdminData();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign In to Admin Panel';
    }
  });

  async function doLogout() {
    try {
      await api('/api/admin/auth', { method: 'POST', body: JSON.stringify({ action: 'logout' }) });
    } catch {
      // Ignore logout error
    }
    showLogin();
  }
  $('sidebarLogoutBtn').addEventListener('click', doLogout);
  $('headerLogoutBtn').addEventListener('click', doLogout);

  // ---- Navigation & Mobile Drawer ----
  const SECTION_TITLES = {
    dashboard: 'Dashboard Overview',
    tasks: 'Daily Work Tasks',
    enquiries: 'Customer Enquiry Management',
    analysis: 'Service Requirement Analysis',
    employees: 'Employee Management',
    'salary-slips': 'Salary Slip Generation (PDF)',
    settings: 'System & Account Settings',
  };

  function closeSidebarMobile() {
    $('adminSidebar').classList.remove('open');
    $('sidebarBackdrop').hidden = true;
  }

  $('mobileMenuBtn').addEventListener('click', () => {
    $('adminSidebar').classList.add('open');
    $('sidebarBackdrop').hidden = false;
  });
  $('sidebarBackdrop').addEventListener('click', closeSidebarMobile);

  async function switchSection(section) {
    state.activeSection = section;
    closeSidebarMobile();
    document.querySelectorAll('.sidebar-nav .nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.section === section);
    });
    document.querySelectorAll('.admin-section').forEach(sec => {
      sec.hidden = sec.id !== `sec-${section}`;
    });
    $('pageHeading').textContent = SECTION_TITLES[section] || 'Admin';

    if (section === 'employees') {
      $('employeesDirectoryView').hidden = false;
      $('employeeProfileView').hidden = true;
      state.currentProfileId = null;
    }

    await loadSectionData(section);
  }

  document.querySelectorAll('.sidebar-nav .nav-item[data-section]').forEach(btn => {
    btn.addEventListener('click', () => switchSection(btn.dataset.section));
  });
  document.addEventListener('click', e => {
    const jumpBtn = e.target.closest('[data-jump]');
    if (jumpBtn) switchSection(jumpBtn.dataset.jump);
  });

  $('headerRefreshBtn').addEventListener('click', () => loadSectionData(state.activeSection));

  // ---- Init Dropdowns & Data ----
  function populateStaticDropdowns() {
    const enqFilterSvc = $('enqFilterService');
    enqFilterSvc.innerHTML = '<option value="">All Services</option>' +
      SERVICES.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');

    const monthOpts = MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
    $('slipMonth').innerHTML = monthOpts;
    $('slipMonth').value = String(new Date().getMonth() + 1);
    $('slipsFilterMonth').innerHTML = '<option value="">All Months</option>' + monthOpts;

    const curYear = new Date().getFullYear();
    const years = [curYear - 1, curYear, curYear + 1];
    $('slipYear').innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
    $('slipYear').value = String(curYear);
  }

  function refreshEmployeeDropdowns() {
    const activeEmps = state.employees;
    const opts = activeEmps.map(e => `<option value="${esc(e.id)}">${esc(e.employee_code)} — ${esc(e.name)}</option>`).join('');
    $('taskFilterEmployee').innerHTML = '<option value="">All Employees</option>' + opts;
    $('slipEmployee').innerHTML = '<option value="">— Select Employee —</option>' + opts;
    $('slipsFilterEmployee').innerHTML = '<option value="">All Employees</option>' + opts;
  }

  async function initAdminData() {
    populateStaticDropdowns();
    await loadEmployeesList();
    await switchSection('dashboard');
  }

  async function loadSectionData(section) {
    try {
      if (section === 'dashboard') await loadDashboard();
      else if (section === 'tasks') await loadTasks();
      else if (section === 'enquiries') await loadEnquiries();
      else if (section === 'analysis') await loadAnalysis();
      else if (section === 'employees') await loadEmployeesList();
      else if (section === 'salary-slips') {
        await loadEmployeesList();
        await loadSalarySlips();
        await previewSlipCalculation();
      } else if (section === 'settings') await loadSettings();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  // ============================================================
  // 1. DASHBOARD & ANALYSIS
  // ============================================================
  async function loadDashboard() {
    const data = await api('/api/admin/dashboard');
    const s = data.summary;
    $('kpiTotalEnq').textContent = s.totalEnquiries;
    $('kpiNewEnq').textContent = s.newEnquiries;
    $('kpiPendingEnq').textContent = s.pendingEnquiries;
    $('kpiCompletedEnq').textContent = s.completedEnquiries;
    $('kpiTotalEmp').textContent = s.totalEmployees;
    $('kpiActiveEmpSub').textContent = `${s.activeEmployees} active employee(s)`;
    $('kpiTodayTasks').textContent = s.todaysTasks;
    $('kpiPendingTasks').textContent = s.pendingTasks;
    $('kpiOverdueSub').textContent = data.overdueTaskCount > 0 ? `${data.overdueTaskCount} overdue` : 'All on track';

    $('ccNewEnqPill').textContent = `${s.newEnquiries} New`;
    $('ccPendingTasksPill').textContent = `${s.pendingTasks} Open`;

    const badgeEnq = $('badgeNewEnquiries');
    badgeEnq.textContent = s.newEnquiries;
    badgeEnq.hidden = s.newEnquiries === 0;

    const badgeTask = $('badgePendingTasks');
    badgeTask.textContent = s.pendingTasks;
    badgeTask.hidden = s.pendingTasks === 0;

    const tbody = $('dashRecentEnquiriesBody');
    if (!data.recentEnquiries.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">No enquiries recorded yet.</td></tr>';
      return;
    }
    tbody.innerHTML = data.recentEnquiries.map(e => `
      <tr>
        <td><strong>${esc(e.enquiry_ref)}</strong></td>
        <td>${esc(e.customer_name)}<br><span class="muted-text" style="font-size:0.75rem;">${esc(e.phone_number)}</span></td>
        <td>${esc(e.requested_service)}</td>
        <td><span class="badge badge-gray">${esc(e.communication_source)}</span></td>
        <td><span class="badge ${statusBadgeClass(e.status)}">${esc(e.status)}</span></td>
        <td><button type="button" class="link-btn" data-dash-view-enq="${esc(e.id)}">View</button></td>
      </tr>
    `).join('');
  }

  $('dashRecentEnquiriesBody').addEventListener('click', async e => {
    const btn = e.target.closest('[data-dash-view-enq]');
    if (!btn) return;
    await switchSection('enquiries');
    openEnquiryDetailModal(btn.dataset.dashViewEnq);
  });

  async function loadAnalysis() {
    const data = await api('/api/admin/dashboard');
    const s = data.summary;
    const rows = data.serviceAnalysis || [];

    $('anaTotal').textContent = s.totalEnquiries;
    $('anaPending').textContent = s.pendingEnquiries;
    $('anaCompleted').textContent = s.completedEnquiries;
    if (rows.length) {
      $('anaTopService').textContent = rows[0].service;
      $('anaTopCount').textContent = `${rows[0].total} enquiry(ies)`;
    } else {
      $('anaTopService').textContent = 'No data yet';
      $('anaTopCount').textContent = '0 enquiries';
    }

    const chart = $('serviceChartContainer');
    const tbody = $('serviceAnalysisTableBody');
    if (!rows.length) {
      chart.innerHTML = '<p class="muted-text">No enquiries available yet to chart.</p>';
      tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">No enquiries recorded yet.</td></tr>';
      return;
    }

    const totalAll = Math.max(1, s.totalEnquiries);
    const maxCount = Math.max(1, ...rows.map(r => r.total));

    chart.innerHTML = rows.map(r => {
      const barPct = Math.round((r.total / maxCount) * 100);
      return `
        <div>
          <div class="bar-row-head">
            <span>${esc(r.service)}</span>
            <span class="muted-text">${r.total} total • ${r.pending} pending • ${r.completed} completed</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${barPct}%"></div></div>
        </div>
      `;
    }).join('');

    tbody.innerHTML = rows.map(r => `
      <tr>
        <td><strong>${esc(r.service)}</strong></td>
        <td>${r.total}</td>
        <td><span class="badge badge-amber">${r.pending}</span></td>
        <td><span class="badge badge-green">${r.completed}</span></td>
        <td>${Math.round((r.total / totalAll) * 100)}%</td>
      </tr>
    `).join('');
  }

  // ============================================================
  // 2. DAILY TASKS
  // ============================================================
  async function loadTasks() {
    const qs = new URLSearchParams();
    if (state.taskView) qs.set('view', state.taskView);
    if ($('taskFilterDate').value) qs.set('date', $('taskFilterDate').value);
    if ($('taskFilterEmployee').value) qs.set('employeeId', $('taskFilterEmployee').value);
    if ($('taskFilterPriority').value) qs.set('priority', $('taskFilterPriority').value);
    if ($('taskFilterStatus').value) qs.set('status', $('taskFilterStatus').value);

    const data = await api(`/api/admin/tasks?${qs.toString()}`);
    state.tasks = data.tasks || [];
    const tbody = $('tasksTableBody');
    if (!state.tasks.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No tasks match the selected filters.</td></tr>';
      return;
    }

    tbody.innerHTML = state.tasks.map(t => `
      <tr>
        <td>
          <strong>${esc(t.title)}</strong>
          ${t.description ? `<div class="muted-text" style="font-size:0.78rem;">${esc(t.description)}</div>` : ''}
        </td>
        <td>${t.assigned_employee ? `${esc(t.assigned_employee.name)}<br><span class="muted-text" style="font-size:0.74rem;">${esc(t.assigned_employee.employee_code)}</span>` : '<span class="muted-text">Unassigned</span>'}</td>
        <td>${esc(t.task_date)}</td>
        <td>${t.deadline ? esc(t.deadline) : '—'}</td>
        <td><span class="badge ${statusBadgeClass(t.priority)}">${esc(t.priority)}</span></td>
        <td>
          <select class="task-status-select" data-task-status="${esc(t.id)}" style="padding:0.25rem 0.45rem;border-radius:6px;border:1px solid var(--border);font-size:0.8rem;">
            ${['Pending', 'In Progress', 'Completed'].map(st => `<option value="${st}" ${t.status === st ? 'selected' : ''}>${st}</option>`).join('')}
          </select>
        </td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn btn-outline btn-sm" data-edit-task="${esc(t.id)}">Edit</button>
          <button type="button" class="btn btn-danger btn-sm" data-del-task="${esc(t.id)}">Delete</button>
        </td>
      </tr>
    `).join('');
  }

  $('taskViewTabs').addEventListener('click', e => {
    const tab = e.target.closest('.seg-tab');
    if (!tab) return;
    state.taskView = tab.dataset.view || '';
    document.querySelectorAll('#taskViewTabs .seg-tab').forEach(t => t.classList.toggle('active', t === tab));
    loadTasks();
  });

  ['taskFilterDate', 'taskFilterEmployee', 'taskFilterPriority', 'taskFilterStatus'].forEach(id => {
    $(id).addEventListener('change', loadTasks);
  });
  $('taskClearFiltersBtn').addEventListener('click', () => {
    $('taskFilterDate').value = '';
    $('taskFilterEmployee').value = '';
    $('taskFilterPriority').value = '';
    $('taskFilterStatus').value = '';
    loadTasks();
  });

  function openTaskModal(task = null) {
    const today = new Date().toISOString().slice(0, 10);
    const empOpts = '<option value="">— Unassigned —</option>' +
      state.employees.map(e => `<option value="${esc(e.id)}" ${task?.assigned_employee_id === e.id ? 'selected' : ''}>${esc(e.employee_code)} — ${esc(e.name)}</option>`).join('');

    openModal(task ? 'Edit Work Task' : 'Add New Daily Task', `
      <form id="taskModalForm">
        <div class="field">
          <label for="mTaskTitle">Task Title *</label>
          <input type="text" id="mTaskTitle" required value="${esc(task?.title || '')}" placeholder="e.g. PLC Panel Ferrule Wiring" />
        </div>
        <div class="field">
          <label for="mTaskDesc">Task Description</label>
          <textarea id="mTaskDesc" rows="3" placeholder="Details, panel reference, tools/materials needed...">${esc(task?.description || '')}</textarea>
        </div>
        <div class="field-row-2">
          <div class="field">
            <label for="mTaskEmp">Assign Employee</label>
            <select id="mTaskEmp">${empOpts}</select>
          </div>
          <div class="field">
            <label for="mTaskPriority">Priority *</label>
            <select id="mTaskPriority">
              ${['High', 'Medium', 'Low'].map(p => `<option value="${p}" ${(task?.priority || 'Medium') === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field-row-3">
          <div class="field">
            <label for="mTaskDate">Task Date *</label>
            <input type="date" id="mTaskDate" required value="${esc(task?.task_date || today)}" />
          </div>
          <div class="field">
            <label for="mTaskDeadline">Deadline</label>
            <input type="date" id="mTaskDeadline" value="${esc(task?.deadline || '')}" />
          </div>
          <div class="field">
            <label for="mTaskStatus">Status *</label>
            <select id="mTaskStatus">
              ${['Pending', 'In Progress', 'Completed'].map(s => `<option value="${s}" ${(task?.status || 'Pending') === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:0.6rem;margin-top:0.5rem;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('modalCloseBtn').click()">Cancel</button>
          <button type="submit" class="btn btn-primary">${task ? 'Save Task Changes' : 'Create Task'}</button>
        </div>
      </form>
    `);

    $('taskModalForm').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        const body = {
          ...(task ? { id: task.id } : {}),
          title: $('mTaskTitle').value.trim(),
          description: $('mTaskDesc').value.trim(),
          assigned_employee_id: $('mTaskEmp').value || null,
          priority: $('mTaskPriority').value,
          task_date: $('mTaskDate').value,
          deadline: $('mTaskDeadline').value || null,
          status: $('mTaskStatus').value,
        };
        await api('/api/admin/tasks', {
          method: task ? 'PATCH' : 'POST',
          body: JSON.stringify(body),
        });
        closeModal();
        showToast(task ? 'Task updated successfully.' : 'Task created successfully.');
        await loadTasks();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  $('addTaskBtn').addEventListener('click', () => openTaskModal(null));

  $('tasksTableBody').addEventListener('change', async e => {
    const sel = e.target.closest('[data-task-status]');
    if (!sel) return;
    try {
      await api('/api/admin/tasks', {
        method: 'PATCH',
        body: JSON.stringify({ id: sel.dataset.taskStatus, status: sel.value }),
      });
      showToast('Task status updated.');
      await loadTasks();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $('tasksTableBody').addEventListener('click', async e => {
    const editBtn = e.target.closest('[data-edit-task]');
    if (editBtn) {
      const task = state.tasks.find(t => t.id === editBtn.dataset.editTask);
      if (task) openTaskModal(task);
      return;
    }
    const delBtn = e.target.closest('[data-del-task]');
    if (delBtn) {
      if (!confirm('Delete this task permanently?')) return;
      try {
        await api(`/api/admin/tasks?id=${encodeURIComponent(delBtn.dataset.delTask)}`, { method: 'DELETE' });
        showToast('Task deleted.');
        await loadTasks();
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  // ============================================================
  // 3. CUSTOMER ENQUIRIES
  // ============================================================
  async function loadEnquiries() {
    const qs = new URLSearchParams();
    if ($('enqFilterSearch').value.trim()) qs.set('search', $('enqFilterSearch').value.trim());
    if ($('enqFilterService').value) qs.set('service', $('enqFilterService').value);
    if ($('enqFilterSource').value) qs.set('source', $('enqFilterSource').value);
    if ($('enqFilterStatus').value) qs.set('status', $('enqFilterStatus').value);
    if ($('enqFilterDate').value) qs.set('date', $('enqFilterDate').value);

    const data = await api(`/api/admin/enquiries?${qs.toString()}`);
    state.enquiries = data.enquiries || [];
    const wrap = $('enquiriesListWrap');

    if (!state.enquiries.length) {
      wrap.innerHTML = '<div class="panel-card empty-cell">No customer enquiries match the current filters.</div>';
      return;
    }

    wrap.innerHTML = state.enquiries.map(enq => {
      const atts = (enq.attachments || []).map(a => `
        <a class="att-chip" href="/api/admin/attachments?id=${esc(a.id)}" target="_blank" rel="noopener noreferrer">
          📎 ${esc(a.original_filename)} (${Math.max(1, Math.round(a.file_size / 1024))} KB)
        </a>
      `).join('');

      const waNum = waPhone(enq.phone_number);
      return `
        <article class="enq-card">
          <div class="enq-card-top">
            <div>
              <span class="enq-ref">${esc(enq.enquiry_ref)}</span>
              <span class="enq-date"> • ${fmtDate(enq.created_at)}</span>
              <span class="badge badge-gray" style="margin-left:0.4rem;">Source: ${esc(enq.communication_source)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:0.5rem;">
              <span class="badge ${statusBadgeClass(enq.status)}">${esc(enq.status)}</span>
              <select data-enq-quick-status="${esc(enq.id)}" style="padding:0.25rem 0.45rem;border-radius:6px;border:1px solid var(--border);font-size:0.8rem;">
                ${ENQ_STATUSES.map(st => `<option value="${st}" ${enq.status === st ? 'selected' : ''}>${st}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="enq-meta-grid">
            <div>
              <div class="enq-col-title">Customer</div>
              <strong>${esc(enq.customer_name)}</strong>
              ${enq.company_name ? `<div class="muted-text" style="font-size:0.8rem;">${esc(enq.company_name)}</div>` : ''}
              <div style="margin-top:0.2rem;font-size:0.82rem;">
                <a href="tel:+${esc(waNum)}" style="color:var(--blue);font-weight:600;">📞 ${esc(enq.phone_number)}</a>
                ${enq.email ? `<br><a href="mailto:${esc(enq.email)}" style="color:var(--blue);">✉ ${esc(enq.email)}</a>` : ''}
              </div>
            </div>
            <div>
              <div class="enq-col-title">Service Requested</div>
              <strong>${esc(enq.requested_service)}</strong>
              <div class="muted-text" style="font-size:0.8rem;">
                ${enq.panel_type ? `Panel: ${esc(enq.panel_type)} • ` : ''}
                ${enq.quantity ? `Qty: ${esc(enq.quantity)}` : ''}
              </div>
              <div class="muted-text" style="font-size:0.78rem;">Preferred: ${esc(enq.preferred_contact)}</div>
            </div>
            <div>
              <div class="enq-col-title">Assignment &amp; Notes</div>
              <div>${enq.assigned_employee ? `<strong>${esc(enq.assigned_employee.name)}</strong> (${esc(enq.assigned_employee.employee_code)})` : '<span class="muted-text">Unassigned</span>'}</div>
              <div class="muted-text" style="font-size:0.78rem;margin-top:0.2rem;">${(enq.notes || []).length} internal note(s)</div>
            </div>
          </div>

          <div class="enq-desc-box">${esc(enq.project_description)}</div>
          ${atts ? `<div class="enq-attachments">${atts}</div>` : ''}

          <div class="enq-card-footer">
            <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
              <a href="tel:+${esc(waNum)}" class="btn btn-outline btn-sm">📞 Call</a>
              ${enq.email ? `<a href="mailto:${esc(enq.email)}" class="btn btn-outline btn-sm">✉ Email</a>` : ''}
              <a href="https://wa.me/${esc(waNum)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm">💬 WhatsApp</a>
            </div>
            <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
              <button type="button" class="btn btn-outline btn-sm" data-view-enq="${esc(enq.id)}">👁 View &amp; Notes</button>
              <button type="button" class="btn btn-outline btn-sm" data-edit-enq="${esc(enq.id)}">✎ Edit</button>
              <button type="button" class="btn btn-danger btn-sm" data-del-enq="${esc(enq.id)}">🗑 Delete</button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  ['enqFilterService', 'enqFilterSource', 'enqFilterStatus', 'enqFilterDate'].forEach(id => {
    $(id).addEventListener('change', loadEnquiries);
  });
  let searchDebounce = null;
  $('enqFilterSearch').addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(loadEnquiries, 280);
  });
  $('enqClearFiltersBtn').addEventListener('click', () => {
    $('enqFilterSearch').value = '';
    $('enqFilterService').value = '';
    $('enqFilterSource').value = '';
    $('enqFilterStatus').value = '';
    $('enqFilterDate').value = '';
    loadEnquiries();
  });

  $('enquiriesListWrap').addEventListener('change', async e => {
    const sel = e.target.closest('[data-enq-quick-status]');
    if (!sel) return;
    try {
      await api('/api/admin/enquiries', {
        method: 'PATCH',
        body: JSON.stringify({ id: sel.dataset.enqQuickStatus, status: sel.value }),
      });
      showToast('Enquiry status updated.');
      await loadEnquiries();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $('enquiriesListWrap').addEventListener('click', async e => {
    const viewBtn = e.target.closest('[data-view-enq]');
    if (viewBtn) return openEnquiryDetailModal(viewBtn.dataset.viewEnq);
    const editBtn = e.target.closest('[data-edit-enq]');
    if (editBtn) {
      const enq = state.enquiries.find(x => x.id === editBtn.dataset.editEnq);
      if (enq) openEnquiryFormModal(enq);
      return;
    }
    const delBtn = e.target.closest('[data-del-enq]');
    if (delBtn) {
      if (!confirm('Delete this enquiry and all its attachments permanently?')) return;
      try {
        await api(`/api/admin/enquiries?id=${encodeURIComponent(delBtn.dataset.delEnq)}`, { method: 'DELETE' });
        showToast('Enquiry deleted.');
        await loadEnquiries();
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  async function openEnquiryDetailModal(id) {
    try {
      const { enquiry: enq } = await api(`/api/admin/enquiries?id=${encodeURIComponent(id)}`);
      const empOpts = '<option value="">— Unassigned —</option>' +
        state.employees.map(e => `<option value="${esc(e.id)}" ${enq.assigned_employee_id === e.id ? 'selected' : ''}>${esc(e.employee_code)} — ${esc(e.name)}</option>`).join('');

      const attsHtml = (enq.attachments || []).length
        ? enq.attachments.map(a => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:0.45rem 0.65rem;border:1px solid var(--border);border-radius:6px;margin-bottom:0.4rem;">
              <span style="font-size:0.83rem;">📎 <strong>${esc(a.original_filename)}</strong> (${Math.max(1, Math.round(a.file_size / 1024))} KB)</span>
              <a class="btn btn-outline btn-sm" href="/api/admin/attachments?id=${esc(a.id)}" target="_blank" rel="noopener noreferrer">Download</a>
            </div>
          `).join('')
        : '<p class="muted-text" style="font-size:0.83rem;">No files attached.</p>';

      const notesHtml = (enq.notes || []).length
        ? enq.notes.map(n => `
            <div style="padding:0.55rem 0.75rem;background:var(--surface-alt);border-left:3px solid var(--blue);border-radius:4px;margin-bottom:0.5rem;">
              <div style="font-size:0.75rem;color:var(--text-muted);">${esc(n.author_name)} • ${fmtDate(n.created_at)}</div>
              <div style="font-size:0.86rem;">${esc(n.note_text)}</div>
            </div>
          `).join('')
        : '<p class="muted-text" style="font-size:0.83rem;">No internal notes yet.</p>';

      openModal(`Enquiry ${enq.enquiry_ref}`, `
        <div style="margin-bottom:1rem;">
          <p><strong>Customer:</strong> ${esc(enq.customer_name)} ${enq.company_name ? `(${esc(enq.company_name)})` : ''}</p>
          <p><strong>Phone:</strong> ${esc(enq.phone_number)} | <strong>Email:</strong> ${esc(enq.email || '—')}</p>
          <p><strong>Service:</strong> ${esc(enq.requested_service)} | <strong>Source:</strong> ${esc(enq.communication_source)}</p>
          <p style="margin-top:0.5rem;padding:0.65rem;background:var(--surface-alt);border-radius:8px;white-space:pre-line;">${esc(enq.project_description)}</p>
        </div>

        <div class="field-row-2">
          <div class="field">
            <label for="detEnqStatus">Update Status</label>
            <select id="detEnqStatus">
              ${ENQ_STATUSES.map(st => `<option value="${st}" ${enq.status === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="detEnqEmp">Assign to Employee</label>
            <select id="detEnqEmp">${empOpts}</select>
          </div>
        </div>
        <button type="button" id="detSaveMetaBtn" class="btn btn-primary btn-sm" style="margin-bottom:1rem;">Save Status &amp; Assignment</button>

        <h4 style="font-size:0.9rem;margin:0.75rem 0 0.45rem;">Attachments</h4>
        ${attsHtml}

        <h4 style="font-size:0.9rem;margin:1rem 0 0.45rem;">Internal Notes</h4>
        <div id="detNotesList">${notesHtml}</div>
        <form id="detAddNoteForm" style="margin-top:0.65rem;display:flex;gap:0.5rem;">
          <input type="text" id="detNoteInput" placeholder="Add internal note (e.g. quoted amount, follow-up)..." required style="flex:1;padding:0.5rem 0.75rem;border:1px solid var(--border);border-radius:8px;" />
          <button type="submit" class="btn btn-outline btn-sm">Add Note</button>
        </form>
      `);

      $('detSaveMetaBtn').addEventListener('click', async () => {
        try {
          await api('/api/admin/enquiries', {
            method: 'PATCH',
            body: JSON.stringify({
              id: enq.id,
              status: $('detEnqStatus').value,
              assigned_employee_id: $('detEnqEmp').value || null,
            }),
          });
          showToast('Enquiry updated.');
          await loadEnquiries();
        } catch (err) {
          showToast(err.message, true);
        }
      });

      $('detAddNoteForm').addEventListener('submit', async ev => {
        ev.preventDefault();
        const noteText = $('detNoteInput').value.trim();
        if (!noteText) return;
        try {
          await api('/api/admin/enquiries', {
            method: 'POST',
            body: JSON.stringify({ action: 'add_note', enquiryId: enq.id, note_text: noteText }),
          });
          showToast('Internal note saved.');
          openEnquiryDetailModal(enq.id);
          await loadEnquiries();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function openEnquiryFormModal(enq = null) {
    const empOpts = '<option value="">— Unassigned —</option>' +
      state.employees.map(e => `<option value="${esc(e.id)}" ${enq?.assigned_employee_id === e.id ? 'selected' : ''}>${esc(e.employee_code)} — ${esc(e.name)}</option>`).join('');

    openModal(enq ? `Edit Enquiry ${enq.enquiry_ref}` : 'Add Manual Customer Enquiry', `
      <form id="enqModalForm">
        <div class="field-row-2">
          <div class="field">
            <label for="mEnqName">Customer Name *</label>
            <input type="text" id="mEnqName" required value="${esc(enq?.customer_name || '')}" />
          </div>
          <div class="field">
            <label for="mEnqCompany">Company Name</label>
            <input type="text" id="mEnqCompany" value="${esc(enq?.company_name || '')}" />
          </div>
        </div>
        <div class="field-row-2">
          <div class="field">
            <label for="mEnqPhone">Contact Number *</label>
            <input type="text" id="mEnqPhone" required value="${esc(enq?.phone_number || '')}" />
          </div>
          <div class="field">
            <label for="mEnqEmail">Email</label>
            <input type="email" id="mEnqEmail" value="${esc(enq?.email || '')}" />
          </div>
        </div>
        <div class="field-row-2">
          <div class="field">
            <label for="mEnqService">Requested Service *</label>
            <select id="mEnqService" required>
              ${SERVICES.map(s => `<option value="${esc(s)}" ${(enq?.requested_service || 'Panel Wiring') === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="mEnqSource">Communication Source *</label>
            <select id="mEnqSource" required>
              ${SOURCES.map(src => `<option value="${src}" ${(enq?.communication_source || 'Phone') === src ? 'selected' : ''}>${src}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field-row-3">
          <div class="field">
            <label for="mEnqPanel">Panel Type</label>
            <input type="text" id="mEnqPanel" value="${esc(enq?.panel_type || '')}" placeholder="MCC, PLC, VFD..." />
          </div>
          <div class="field">
            <label for="mEnqQty">Quantity</label>
            <input type="text" id="mEnqQty" value="${esc(enq?.quantity || '')}" />
          </div>
          <div class="field">
            <label for="mEnqStatus">Status</label>
            <select id="mEnqStatus">
              ${ENQ_STATUSES.map(st => `<option value="${st}" ${(enq?.status || 'New') === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field">
          <label for="mEnqEmp">Assign Employee</label>
          <select id="mEnqEmp">${empOpts}</select>
        </div>
        <div class="field">
          <label for="mEnqDesc">Project Description *</label>
          <textarea id="mEnqDesc" rows="3" required>${esc(enq?.project_description || '')}</textarea>
        </div>
        ${!enq ? `
        <div class="field">
          <label for="mEnqFile">Optional Attachment (up to 4 MB)</label>
          <input type="file" id="mEnqFile" />
        </div>` : ''}
        <div style="display:flex;justify-content:flex-end;gap:0.6rem;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('modalCloseBtn').click()">Cancel</button>
          <button type="submit" class="btn btn-primary">${enq ? 'Save Changes' : 'Save Enquiry'}</button>
        </div>
      </form>
    `);

    $('enqModalForm').addEventListener('submit', async ev => {
      ev.preventDefault();
      try {
        const body = {
          ...(enq ? { id: enq.id } : {}),
          customer_name: $('mEnqName').value.trim(),
          company_name: $('mEnqCompany').value.trim(),
          phone_number: $('mEnqPhone').value.trim(),
          email: $('mEnqEmail').value.trim(),
          requested_service: $('mEnqService').value,
          communication_source: $('mEnqSource').value,
          panel_type: $('mEnqPanel').value.trim(),
          quantity: $('mEnqQty').value.trim(),
          status: $('mEnqStatus').value,
          assigned_employee_id: $('mEnqEmp').value || null,
          project_description: $('mEnqDesc').value.trim(),
        };
        const res = await api('/api/admin/enquiries', {
          method: enq ? 'PATCH' : 'POST',
          body: JSON.stringify(body),
        });

        const fileInput = $('mEnqFile');
        if (!enq && fileInput && fileInput.files.length > 0) {
          const fd = new FormData();
          fd.append('enquiryId', res.enquiry.id);
          fd.append('uploadToken', res.uploadToken);
          fd.append('file', fileInput.files[0]);
          const upRes = await fetch('/api/enquiries-upload', { method: 'POST', credentials: 'same-origin', body: fd });
          if (!upRes.ok) {
            const upErr = await upRes.json().catch(() => ({}));
            throw new Error(upErr.error || 'Enquiry saved, but attachment upload failed.');
          }
        }

        closeModal();
        showToast(enq ? 'Enquiry updated.' : 'Manual enquiry recorded.');
        await loadEnquiries();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  $('addManualEnquiryBtn').addEventListener('click', () => openEnquiryFormModal(null));

  // ============================================================
  // 4. EMPLOYEES & PROFILE
  // ============================================================
  async function loadEmployeesList() {
    const qs = new URLSearchParams();
    if ($('empFilterSearch').value.trim()) qs.set('search', $('empFilterSearch').value.trim());
    if ($('empFilterStatus').value) qs.set('status', $('empFilterStatus').value);
    const data = await api(`/api/admin/employees?${qs.toString()}`);
    state.employees = data.employees || [];
    refreshEmployeeDropdowns();

    const tbody = $('employeesTableBody');
    if (!state.employees.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No employees found. Click "Register Employee" to add staff.</td></tr>';
      return;
    }

    tbody.innerHTML = state.employees.map(emp => `
      <tr>
        <td><strong>${esc(emp.employee_code)}</strong></td>
        <td>
          <button type="button" class="link-btn" data-open-emp="${esc(emp.id)}" style="font-size:0.9rem;">${esc(emp.name)}</button>
          <div class="muted-text" style="font-size:0.76rem;">${esc(emp.job_role)} • Joined ${esc(emp.joining_date)}</div>
        </td>
        <td>${esc(emp.contact_number)}<br><span class="muted-text" style="font-size:0.75rem;">${esc(emp.email || '—')}</span></td>
        <td><strong>${inr(emp.monthly_basic_salary)}</strong><br><span class="muted-text" style="font-size:0.75rem;">${emp.working_hours_per_day} hrs/day</span></td>
        <td>TA: ${inr(emp.travelling_allowance)}<br><span class="muted-text" style="font-size:0.75rem;">OT: ${inr(emp.overtime_wages_per_hour)}/hr</span></td>
        <td><span class="badge ${statusBadgeClass(emp.status)}">${esc(emp.status)}</span></td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn btn-outline btn-sm" data-open-emp="${esc(emp.id)}">Profile</button>
          <button type="button" class="btn btn-outline btn-sm" data-edit-emp="${esc(emp.id)}">Edit</button>
          <button type="button" class="btn btn-danger btn-sm" data-del-emp="${esc(emp.id)}">Delete</button>
        </td>
      </tr>
    `).join('');
  }

  $('empFilterStatus').addEventListener('change', loadEmployeesList);
  $('empFilterSearch').addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(loadEmployeesList, 250);
  });
  $('empClearFiltersBtn').addEventListener('click', () => {
    $('empFilterSearch').value = '';
    $('empFilterStatus').value = '';
    loadEmployeesList();
  });

  function openEmployeeModal(emp = null) {
    const today = new Date().toISOString().slice(0, 10);
    openModal(emp ? `Edit Employee — ${emp.employee_code}` : 'Register New Employee', `
      <form id="empModalForm">
        ${emp ? `<div class="field"><label>Employee ID (Auto-generated)</label><input type="text" value="${esc(emp.employee_code)}" disabled /></div>` : '<p class="muted-text" style="font-size:0.8rem;margin-bottom:0.75rem;">Employee ID (e.g. YE-EMP-001) will be automatically generated.</p>'}
        <div class="field-row-2">
          <div class="field">
            <label for="mEmpName">Employee Name *</label>
            <input type="text" id="mEmpName" required value="${esc(emp?.name || '')}" />
          </div>
          <div class="field">
            <label for="mEmpAge">Age</label>
            <input type="number" id="mEmpAge" min="18" max="90" value="${esc(emp?.age || '')}" />
          </div>
        </div>
        <div class="field-row-2">
          <div class="field">
            <label for="mEmpPhone">Contact Number *</label>
            <input type="text" id="mEmpPhone" required value="${esc(emp?.contact_number || '')}" />
          </div>
          <div class="field">
            <label for="mEmpEmail">Email Address</label>
            <input type="email" id="mEmpEmail" value="${esc(emp?.email || '')}" />
          </div>
        </div>
        <div class="field-row-2">
          <div class="field">
            <label for="mEmpRole">Job Role *</label>
            <input type="text" id="mEmpRole" required value="${esc(emp?.job_role || '')}" placeholder="e.g. Senior Panel Wireman" />
          </div>
          <div class="field">
            <label for="mEmpJoin">Joining Date *</label>
            <input type="date" id="mEmpJoin" required value="${esc(emp?.joining_date || today)}" />
          </div>
        </div>
        <div class="field-row-2">
          <div class="field">
            <label for="mEmpSalary">Monthly Basic Salary (₹) *</label>
            <input type="number" id="mEmpSalary" step="0.01" min="0" required value="${esc(emp?.monthly_basic_salary ?? '')}" />
          </div>
          <div class="field">
            <label for="mEmpTA">Travelling Allowance Provided (₹)</label>
            <input type="number" id="mEmpTA" step="0.01" min="0" value="${esc(emp?.travelling_allowance ?? 0)}" />
          </div>
        </div>
        <div class="field-row-3">
          <div class="field">
            <label for="mEmpHours">Working Hours / Day *</label>
            <input type="number" id="mEmpHours" step="0.5" min="1" max="24" required value="${esc(emp?.working_hours_per_day ?? 8)}" />
          </div>
          <div class="field">
            <label for="mEmpOT">Overtime Wages / Hour (₹) *</label>
            <input type="number" id="mEmpOT" step="0.01" min="0" required value="${esc(emp?.overtime_wages_per_hour ?? 0)}" />
          </div>
          <div class="field">
            <label for="mEmpStatus">Employee Status *</label>
            <select id="mEmpStatus">
              <option value="Active" ${(emp?.status || 'Active') === 'Active' ? 'selected' : ''}>Active</option>
              <option value="Inactive" ${emp?.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
            </select>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:0.6rem;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('modalCloseBtn').click()">Cancel</button>
          <button type="submit" class="btn btn-primary">${emp ? 'Update Employee' : 'Register Employee'}</button>
        </div>
      </form>
    `);

    $('empModalForm').addEventListener('submit', async ev => {
      ev.preventDefault();
      try {
        const body = {
          ...(emp ? { id: emp.id } : {}),
          name: $('mEmpName').value.trim(),
          age: $('mEmpAge').value ? parseInt($('mEmpAge').value, 10) : null,
          contact_number: $('mEmpPhone').value.trim(),
          email: $('mEmpEmail').value.trim(),
          job_role: $('mEmpRole').value.trim(),
          joining_date: $('mEmpJoin').value,
          monthly_basic_salary: Number($('mEmpSalary').value || 0),
          travelling_allowance: Number($('mEmpTA').value || 0),
          working_hours_per_day: Number($('mEmpHours').value || 8),
          overtime_wages_per_hour: Number($('mEmpOT').value || 0),
          status: $('mEmpStatus').value,
        };
        await api('/api/admin/employees', {
          method: emp ? 'PATCH' : 'POST',
          body: JSON.stringify(body),
        });
        closeModal();
        showToast(emp ? 'Employee updated.' : 'Employee registered.');
        await loadEmployeesList();
        if (state.currentProfileId && emp && state.currentProfileId === emp.id) {
          openEmployeeProfile(emp.id);
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  $('addEmployeeBtn').addEventListener('click', () => openEmployeeModal(null));

  $('employeesTableBody').addEventListener('click', async e => {
    const openBtn = e.target.closest('[data-open-emp]');
    if (openBtn) return openEmployeeProfile(openBtn.dataset.openEmp);

    const editBtn = e.target.closest('[data-edit-emp]');
    if (editBtn) {
      const emp = state.employees.find(x => x.id === editBtn.dataset.editEmp);
      if (emp) openEmployeeModal(emp);
      return;
    }

    const delBtn = e.target.closest('[data-del-emp]');
    if (delBtn) {
      if (!confirm('Delete this employee record permanently? (You can also edit status to Inactive instead.)')) return;
      try {
        await api(`/api/admin/employees?id=${encodeURIComponent(delBtn.dataset.delEmp)}`, { method: 'DELETE' });
        showToast('Employee deleted.');
        await loadEmployeesList();
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  async function openEmployeeProfile(id) {
    try {
      const profile = await api(`/api/admin/employees?id=${encodeURIComponent(id)}`);
      const { employee: emp, tasks, taskStats, attendance, salarySlips } = profile;
      state.currentProfileId = emp.id;

      $('employeesDirectoryView').hidden = true;
      $('employeeProfileView').hidden = false;
      $('profName').textContent = emp.name;
      $('profSub').textContent = `${emp.employee_code} • ${emp.job_role} • ${emp.status}`;

      $('profPersonalList').innerHTML = `
        <dt>Employee ID</dt><dd>${esc(emp.employee_code)}</dd>
        <dt>Status</dt><dd><span class="badge ${statusBadgeClass(emp.status)}">${esc(emp.status)}</span></dd>
        <dt>Age</dt><dd>${esc(emp.age || '—')}</dd>
        <dt>Joining Date</dt><dd>${esc(emp.joining_date)}</dd>
        <dt>Contact Number</dt><dd>${esc(emp.contact_number)}</dd>
        <dt>Email Address</dt><dd>${esc(emp.email || '—')}</dd>
      `;

      $('profSalaryList').innerHTML = `
        <dt>Monthly Basic Salary</dt><dd>${inr(emp.monthly_basic_salary)}</dd>
        <dt>Travelling Allowance</dt><dd>${inr(emp.travelling_allowance)}</dd>
        <dt>Working Hours / Day</dt><dd>${esc(emp.working_hours_per_day)} hrs</dd>
        <dt>Overtime Wages / Hour</dt><dd>${inr(emp.overtime_wages_per_hour)} / hr</dd>
      `;

      $('profTasksTotal').textContent = taskStats.total;
      $('profTasksCompleted').textContent = taskStats.completed;
      $('profTasksPending').textContent = taskStats.pending;

      $('profTasksBody').innerHTML = tasks.length
        ? tasks.map(t => `
            <tr>
              <td><strong>${esc(t.title)}</strong></td>
              <td>${esc(t.task_date)}</td>
              <td>${esc(t.deadline || '—')}</td>
              <td><span class="badge ${statusBadgeClass(t.priority)}">${esc(t.priority)}</span></td>
              <td><span class="badge ${statusBadgeClass(t.status)}">${esc(t.status)}</span></td>
            </tr>
          `).join('')
        : '<tr><td colspan="5" class="empty-cell">No tasks assigned to this employee.</td></tr>';

      $('profAttendanceBody').innerHTML = attendance.length
        ? attendance.map(a => `
            <tr>
              <td><strong>${MONTHS[a.month - 1]} ${a.year}</strong></td>
              <td>${a.total_working_days}</td>
              <td>${a.actual_working_hours} hrs</td>
              <td>${a.overtime_hours} hrs</td>
              <td><strong>${inr(a.overtime_payment)}</strong></td>
              <td>${inr(a.travelling_allowance)}</td>
              <td>${inr(a.deductions)}</td>
            </tr>
          `).join('')
        : '<tr><td colspan="7" class="empty-cell">No monthly attendance records entered yet.</td></tr>';

      $('profSlipsBody').innerHTML = salarySlips.length
        ? salarySlips.map(s => `
            <tr>
              <td><strong>${esc(s.slip_number)}</strong></td>
              <td>${MONTHS[s.salary_month - 1]} ${s.salary_year}</td>
              <td>${inr(s.basic_salary)}</td>
              <td>${inr(s.travelling_allowance)}</td>
              <td>${inr(s.total_overtime_payment)}</td>
              <td>${inr(s.deductions)}</td>
              <td><strong>${inr(s.net_salary)}</strong></td>
              <td>
                <button type="button" class="btn btn-outline btn-sm" data-preview-slip="${esc(s.id)}">Preview</button>
                <a class="btn btn-primary btn-sm" href="/api/admin/salary-slips?action=pdf&id=${esc(s.id)}">PDF</a>
              </td>
            </tr>
          `).join('')
        : '<tr><td colspan="8" class="empty-cell">No salary slips generated for this employee yet.</td></tr>';

      $('profEditBtn').onclick = () => openEmployeeModal(emp);
      $('profAttendanceBtn').onclick = () => openAttendanceModal(emp.id);
      $('profSlipBtn').onclick = async () => {
        await switchSection('salary-slips');
        $('slipEmployee').value = emp.id;
        await previewSlipCalculation();
      };
    } catch (err) {
      showToast(err.message, true);
    }
  }

  $('backToEmployeesBtn').addEventListener('click', () => {
    $('employeeProfileView').hidden = true;
    $('employeesDirectoryView').hidden = false;
    state.currentProfileId = null;
  });

  $('profSlipsBody').addEventListener('click', e => {
    const btn = e.target.closest('[data-preview-slip]');
    if (btn) openSlipPreviewModal(btn.dataset.previewSlip);
  });

  // ---- Monthly Working Hours & Overtime Modal ----
  function openAttendanceModal(preselectEmpId = '') {
    const now = new Date();
    const empOpts = state.employees.map(e =>
      `<option value="${esc(e.id)}" ${preselectEmpId === e.id ? 'selected' : ''}>${esc(e.employee_code)} — ${esc(e.name)} (OT: ${inr(e.overtime_wages_per_hour)}/hr)</option>`
    ).join('');

    openModal('Enter Monthly Working Hours & Overtime', `
      <form id="attModalForm">
        <div class="field">
          <label for="mAttEmp">Employee *</label>
          <select id="mAttEmp" required><option value="">— Select Employee —</option>${empOpts}</select>
        </div>
        <div class="field-row-2">
          <div class="field">
            <label for="mAttMonth">Month *</label>
            <select id="mAttMonth">
              ${MONTHS.map((m, i) => `<option value="${i + 1}" ${now.getMonth() === i ? 'selected' : ''}>${m}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="mAttYear">Year *</label>
            <input type="number" id="mAttYear" value="${now.getFullYear()}" min="2020" max="2099" required />
          </div>
        </div>
        <div class="field-row-3">
          <div class="field">
            <label for="mAttDays">Total Working Days *</label>
            <input type="number" id="mAttDays" step="0.5" min="0" max="31" required value="26" />
          </div>
          <div class="field">
            <label for="mAttHours">Actual Working Hours *</label>
            <input type="number" id="mAttHours" step="0.5" min="0" required value="208" />
          </div>
          <div class="field">
            <label for="mAttOT">Overtime Hours *</label>
            <input type="number" id="mAttOT" step="0.5" min="0" required value="0" />
          </div>
        </div>
        <div id="attOtCalcPreview" class="calc-preview-box" style="margin-top:0;margin-bottom:0.85rem;">
          Overtime Payment = 0 hrs × ₹0.00/hr = <strong>₹0.00</strong>
        </div>
        <div class="field-row-3">
          <div class="field">
            <label for="mAttTA">Travelling Allowance (₹)</label>
            <input type="number" id="mAttTA" step="0.01" min="0" value="0" />
          </div>
          <div class="field">
            <label for="mAttOther">Other Allowances (₹)</label>
            <input type="number" id="mAttOther" step="0.01" min="0" value="0" />
          </div>
          <div class="field">
            <label for="mAttDed">Deductions (₹)</label>
            <input type="number" id="mAttDed" step="0.01" min="0" value="0" />
          </div>
        </div>
        <div class="field">
          <label for="mAttNotes">Attendance Notes</label>
          <input type="text" id="mAttNotes" placeholder="Optional remarks for this month..." />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:0.6rem;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('modalCloseBtn').click()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Attendance Record</button>
        </div>
      </form>
    `);

    function updateOtPreview() {
      const emp = state.employees.find(e => e.id === $('mAttEmp').value);
      const rate = Number(emp?.overtime_wages_per_hour || 0);
      const hrs = Number($('mAttOT').value || 0);
      const pay = hrs * rate;
      $('attOtCalcPreview').innerHTML = `Overtime Payment = ${hrs} hrs × ${inr(rate)}/hr = <strong>${inr(pay)}</strong>`;
    }

    async function loadExistingAtt() {
      const empId = $('mAttEmp').value;
      const emp = state.employees.find(e => e.id === empId);
      if (emp) $('mAttTA').value = emp.travelling_allowance ?? 0;
      if (empId) {
        try {
          const { attendance } = await api(
            `/api/admin/employees?action=attendance&employeeId=${encodeURIComponent(empId)}&month=${$('mAttMonth').value}&year=${$('mAttYear').value}`
          );
          if (attendance) {
            $('mAttDays').value = attendance.total_working_days;
            $('mAttHours').value = attendance.actual_working_hours;
            $('mAttOT').value = attendance.overtime_hours;
            $('mAttTA').value = attendance.travelling_allowance;
            $('mAttOther').value = attendance.other_allowances || 0;
            $('mAttDed').value = attendance.deductions || 0;
            $('mAttNotes').value = attendance.notes || '';
          }
        } catch {
          // Ignore lookup error
        }
      }
      updateOtPreview();
    }

    $('mAttEmp').addEventListener('change', loadExistingAtt);
    $('mAttMonth').addEventListener('change', loadExistingAtt);
    $('mAttYear').addEventListener('change', loadExistingAtt);
    $('mAttOT').addEventListener('input', updateOtPreview);
    loadExistingAtt();

    $('attModalForm').addEventListener('submit', async ev => {
      ev.preventDefault();
      try {
        await api('/api/admin/employees', {
          method: 'POST',
          body: JSON.stringify({
            action: 'save_attendance',
            employee_id: $('mAttEmp').value,
            month: Number($('mAttMonth').value),
            year: Number($('mAttYear').value),
            total_working_days: Number($('mAttDays').value),
            actual_working_hours: Number($('mAttHours').value),
            overtime_hours: Number($('mAttOT').value),
            travelling_allowance: Number($('mAttTA').value || 0),
            other_allowances: Number($('mAttOther').value || 0),
            deductions: Number($('mAttDed').value || 0),
            notes: $('mAttNotes').value.trim(),
          }),
        });
        closeModal();
        showToast('Monthly attendance & overtime saved.');
        if (state.currentProfileId === $('mAttEmp').value) {
          openEmployeeProfile(state.currentProfileId);
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  $('openAttendanceModalBtn').addEventListener('click', () => openAttendanceModal(''));

  // ============================================================
  // 5. SALARY SLIPS (PDF)
  // ============================================================
  async function previewSlipCalculation() {
    const empId = $('slipEmployee').value;
    const box = $('slipPreviewCalcBox');
    if (!empId) {
      box.hidden = true;
      return;
    }
    const emp = state.employees.find(e => e.id === empId);
    if (!emp) {
      box.hidden = true;
      return;
    }
    const month = $('slipMonth').value;
    const year = $('slipYear').value;
    let att = null;
    try {
      const res = await api(`/api/admin/employees?action=attendance&employeeId=${encodeURIComponent(empId)}&month=${month}&year=${year}`);
      att = res.attendance;
    } catch {
      att = null;
    }

    const basic = Number(emp.monthly_basic_salary || 0);
    const ta = att ? Number(att.travelling_allowance || 0) : Number(emp.travelling_allowance || 0);
    const otHrs = att ? Number(att.overtime_hours || 0) : 0;
    const otRate = Number(emp.overtime_wages_per_hour || 0);
    const otPay = otHrs * otRate;
    const other = Number($('slipOtherAllow').value || (att ? att.other_allowances : 0) || 0);
    const ded = Number($('slipDeductions').value || (att ? att.deductions : 0) || 0);
    const net = basic + ta + otPay + other - ded;

    box.hidden = false;
    box.innerHTML = `
      <strong>Calculation Preview (${esc(emp.name)} — ${MONTHS[month - 1]} ${year}):</strong>
      ${att ? `<span class="badge badge-green" style="margin-left:0.4rem;">Attendance Found (${att.total_working_days} days, ${att.actual_working_hours} hrs)</span>`
            : `<span class="badge badge-amber" style="margin-left:0.4rem;">No attendance entered for this month (0 OT hrs)</span>`}
      <div style="margin-top:0.5rem;">
        Basic (${inr(basic)}) + Travelling Allowance (${inr(ta)}) + Overtime (${otHrs} hrs × ${inr(otRate)} = ${inr(otPay)}) + Other (${inr(other)}) − Deductions (${inr(ded)})
        = <strong style="font-size:1rem;color:var(--blue);">Net Payable: ${inr(net)}</strong>
      </div>
    `;
  }

  ['slipEmployee', 'slipMonth', 'slipYear'].forEach(id => {
    $(id).addEventListener('change', async () => {
      const empId = $('slipEmployee').value;
      if (empId) {
        try {
          const res = await api(`/api/admin/employees?action=attendance&employeeId=${encodeURIComponent(empId)}&month=${$('slipMonth').value}&year=${$('slipYear').value}`);
          if (res.attendance) {
            $('slipOtherAllow').value = res.attendance.other_allowances || 0;
            $('slipDeductions').value = res.attendance.deductions || 0;
          }
        } catch {
          // ignore
        }
      }
      previewSlipCalculation();
    });
  });
  ['slipOtherAllow', 'slipDeductions'].forEach(id => $(id).addEventListener('input', previewSlipCalculation));

  $('salarySlipForm').addEventListener('submit', async e => {
    e.preventDefault();
    const payload = {
      employee_id: $('slipEmployee').value,
      salary_month: Number($('slipMonth').value),
      salary_year: Number($('slipYear').value),
      other_allowances: Number($('slipOtherAllow').value || 0),
      deductions: Number($('slipDeductions').value || 0),
      confirmOverwrite: false,
    };
    try {
      const res = await api('/api/admin/salary-slips', { method: 'POST', body: JSON.stringify(payload) });
      showToast('Salary slip generated successfully.');
      await loadSalarySlips();
      openSlipPreviewModal(res.slip.id);
    } catch (err) {
      if (err.status === 409 && err.data?.code === 'DUPLICATE_SALARY_SLIP') {
        if (confirm(`${err.message}\n\nDo you want to overwrite and regenerate this salary slip?`)) {
          try {
            payload.confirmOverwrite = true;
            const res2 = await api('/api/admin/salary-slips', { method: 'POST', body: JSON.stringify(payload) });
            showToast('Salary slip regenerated successfully.');
            await loadSalarySlips();
            openSlipPreviewModal(res2.slip.id);
          } catch (err2) {
            showToast(err2.message, true);
          }
        }
      } else {
        showToast(err.message, true);
      }
    }
  });

  async function loadSalarySlips() {
    const qs = new URLSearchParams();
    if ($('slipsFilterEmployee').value) qs.set('employeeId', $('slipsFilterEmployee').value);
    if ($('slipsFilterMonth').value) qs.set('month', $('slipsFilterMonth').value);
    const data = await api(`/api/admin/salary-slips?${qs.toString()}`);
    state.slips = data.slips || [];

    const tbody = $('salarySlipsTableBody');
    if (!state.slips.length) {
      tbody.innerHTML = '<tr><td colspan="10" class="empty-cell">No salary slips generated yet.</td></tr>';
      return;
    }

    tbody.innerHTML = state.slips.map(s => `
      <tr>
        <td><strong>${esc(s.slip_number)}</strong></td>
        <td>${esc(s.employee_name)}<br><span class="muted-text" style="font-size:0.75rem;">${esc(s.employee_code)} • ${esc(s.job_role)}</span></td>
        <td>${MONTHS[s.salary_month - 1]} ${s.salary_year}</td>
        <td>${inr(s.basic_salary)}</td>
        <td>${inr(s.travelling_allowance)}</td>
        <td>${inr(s.total_overtime_payment)}<br><span class="muted-text" style="font-size:0.72rem;">${s.overtime_hours}h × ${inr(s.overtime_wages_per_hour)}</span></td>
        <td>${inr(s.other_allowances)}</td>
        <td class="text-red">${inr(s.deductions)}</td>
        <td><strong class="text-blue">${inr(s.net_salary)}</strong></td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn btn-outline btn-sm" data-slip-preview="${esc(s.id)}">Preview</button>
          <a class="btn btn-primary btn-sm" href="/api/admin/salary-slips?action=pdf&id=${esc(s.id)}">Download PDF</a>
          <button type="button" class="btn btn-danger btn-sm" data-slip-del="${esc(s.id)}">Del</button>
        </td>
      </tr>
    `).join('');
  }

  $('slipsFilterEmployee').addEventListener('change', loadSalarySlips);
  $('slipsFilterMonth').addEventListener('change', loadSalarySlips);

  $('salarySlipsTableBody').addEventListener('click', async e => {
    const prevBtn = e.target.closest('[data-slip-preview]');
    if (prevBtn) return openSlipPreviewModal(prevBtn.dataset.slipPreview);
    const delBtn = e.target.closest('[data-slip-del]');
    if (delBtn) {
      if (!confirm('Delete this saved salary slip?')) return;
      try {
        await api(`/api/admin/salary-slips?id=${encodeURIComponent(delBtn.dataset.slipDel)}`, { method: 'DELETE' });
        showToast('Salary slip deleted.');
        await loadSalarySlips();
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  async function openSlipPreviewModal(slipId) {
    try {
      const [{ slip }, settingsRes] = await Promise.all([
        api(`/api/admin/salary-slips?id=${encodeURIComponent(slipId)}`),
        api('/api/admin/settings'),
      ]);
      const co = settingsRes.settings || {};
      const period = `${MONTHS[slip.salary_month - 1]} ${slip.salary_year}`;

      openModal(`Salary Slip Preview — ${slip.slip_number}`, `
        <div class="slip-paper">
          <div class="slip-paper-head">
            <img src="/IMAGES/LOGO/Company%20Logo.png" alt="Yuvraj Electricals Logo" />
            <div>
              <strong style="font-size:1.1rem;letter-spacing:0.02em;">${esc(co.company_name || 'YUVRAJ ELECTRICALS')}</strong>
              <div style="font-size:0.78rem;color:#cbd5e1;">${esc(co.tagline || 'Electrify your business with our expertise.')}</div>
              <div style="font-size:0.74rem;color:#93c5fd;">Phone: ${esc(co.phone_primary || '9920124975')} • ${esc(co.email || 'yuvrajshelar45@gmail.com')}</div>
            </div>
          </div>
          <div class="slip-paper-body">
            <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:1rem;">
              <div><strong>SALARY SLIP — ${esc(period)}</strong></div>
              <div class="muted-text" style="font-size:0.82rem;">Slip No: ${esc(slip.slip_number)}</div>
            </div>

            <div class="kv-list" style="background:var(--surface-alt);padding:0.75rem 0.9rem;border-radius:8px;margin-bottom:1rem;">
              <dt>Employee Name</dt><dd>${esc(slip.employee_name)}</dd>
              <dt>Employee ID</dt><dd>${esc(slip.employee_code)}</dd>
              <dt>Job Role</dt><dd>${esc(slip.job_role)}</dd>
              <dt>Email</dt><dd>${esc(slip.employee_email || '—')}</dd>
              <dt>Salary Month</dt><dd>${esc(period)}</dd>
              <dt>Working Days / Hrs</dt><dd>${slip.total_working_days || 0} days / ${slip.actual_working_hours || 0} hrs</dd>
            </div>

            <table class="data-table" style="margin-bottom:1rem;">
              <thead>
                <tr><th>COMPONENT</th><th>CALCULATION</th><th style="text-align:right;">AMOUNT</th></tr>
              </thead>
              <tbody>
                <tr><td>Basic Monthly Salary</td><td>Fixed monthly pay</td><td style="text-align:right;">${inr(slip.basic_salary)}</td></tr>
                <tr><td>Travelling Allowance</td><td>Monthly TA</td><td style="text-align:right;">${inr(slip.travelling_allowance)}</td></tr>
                <tr><td>Overtime Payment</td><td>${slip.overtime_hours} hrs × ${inr(slip.overtime_wages_per_hour)}/hr</td><td style="text-align:right;">${inr(slip.total_overtime_payment)}</td></tr>
                <tr><td>Other Allowances</td><td>Additional allowances</td><td style="text-align:right;">${inr(slip.other_allowances)}</td></tr>
                <tr><td>Deductions</td><td>Advances / deductions</td><td style="text-align:right;color:var(--red);">- ${inr(slip.deductions)}</td></tr>
              </tbody>
            </table>

            <div style="background:var(--blue-soft);border:1px solid #93c5fd;border-radius:8px;padding:0.85rem 1rem;display:flex;justify-content:space-between;align-items:center;">
              <strong>NET SALARY PAYABLE</strong>
              <strong style="font-size:1.2rem;color:var(--blue);">${inr(slip.net_salary)}</strong>
            </div>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:0.65rem;margin-top:1rem;">
          <a href="/api/admin/salary-slips?action=pdf&id=${esc(slip.id)}&inline=1" target="_blank" rel="noopener noreferrer" class="btn btn-outline">Open PDF in Tab</a>
          <a href="/api/admin/salary-slips?action=pdf&id=${esc(slip.id)}" class="btn btn-primary">⬇ Download PDF</a>
        </div>
      `);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  // ============================================================
  // 6. SETTINGS
  // ============================================================
  async function loadSettings() {
    const res = await api('/api/admin/settings');
    const s = res.settings || {};
    state.settings = s;
    $('setCompanyName').value = s.company_name || 'Yuvraj Electricals';
    $('setOwnerName').value = s.owner_name || 'Yuvraj Shelar';
    $('setPhone1').value = s.phone_primary || '9920124975';
    $('setPhone2').value = s.phone_secondary || '7738411135';
    $('setEmail').value = s.email || 'yuvrajshelar45@gmail.com';
    $('setTagline').value = s.tagline || 'Electrify your business with our expertise.';

    $('settingsSysInfo').innerHTML = `
      <strong>System Status</strong><br>
      Database &amp; Storage Driver: <strong>${esc(res.storageMode === 'supabase' ? 'Supabase PostgreSQL + Private Storage Bucket' : 'Local Dev Persistent Store (dev testing only)')}</strong><br>
      Signed in Administrator: <strong>${esc(state.admin?.username || '')} (${esc(state.admin?.email || '')})</strong>
    `;
  }

  $('settingsForm').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          company_name: $('setCompanyName').value.trim(),
          owner_name: $('setOwnerName').value.trim(),
          phone_primary: $('setPhone1').value.trim(),
          phone_secondary: $('setPhone2').value.trim(),
          email: $('setEmail').value.trim(),
          tagline: $('setTagline').value.trim(),
        }),
      });
      showToast('Company settings updated.');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $('changePasswordForm').addEventListener('submit', async e => {
    e.preventDefault();
    const cur = $('curPassword').value;
    const nw = $('newPassword').value;
    const conf = $('confirmNewPassword').value;
    if (nw !== conf) {
      showToast('New password and confirmation do not match.', true);
      return;
    }
    try {
      await api('/api/admin/auth', {
        method: 'POST',
        body: JSON.stringify({ action: 'change_password', currentPassword: cur, newPassword: nw }),
      });
      $('changePasswordForm').reset();
      showToast('Admin password updated successfully.');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Boot
  checkSession();
})();
