'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const ROOT = process.cwd();

// Isolated temp test configuration
process.env.ALLOW_LOCAL_DEV_STORE = 'true';
process.env.ADMIN_SESSION_SECRET = 'test-session-secret-yuvraj-electricals-123456';
process.env.ADMIN_USERNAME = 'admin';
process.env.ADMIN_EMAIL = 'yuvrajshelar45@gmail.com';
process.env.ADMIN_PASSWORD = 'TestPassword@123';

const { createServer } = require('./dev-server');

async function runTests() {
  console.log('1. Checking JS syntax...');
  ['script.js', 'admin/admin.js', 'api/enquiries.js', 'api/admin/salary-slips.js'].forEach(rel => {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    new vm.Script(code, { filename: rel });
  });
  console.log('   OK: All frontend & backend JS parses cleanly.');

  console.log('2. Checking HTML pages for logo, PCC removal, and structure...');
  const publicPages = [
    'index.html',
    'services.html',
    'about.html',
    'contact.html',
    'service-panel-wiring.html',
    'service-panel-assembly.html',
    'service-busbar-assembly.html',
    'service-door-cutout.html',
    'service-panel-fabrication.html',
  ];

  for (const page of publicPages) {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
    assert(!/\bpcc\b/i.test(html), `${page} still contains "PCC"!`);
    assert(html.includes('Company%20Logo.png') || html.includes('Company Logo.png'), `${page} missing Company Logo.png`);
    assert(html.includes('9920124975') && html.includes('yuvrajshelar45@gmail.com'), `${page} missing contact info`);
  }

  // Check About Us section order: OUR OFFICE LOCATION -> How We Work -> Our Work
  const aboutHtml = fs.readFileSync(path.join(ROOT, 'about.html'), 'utf8');
  const posLoc = aboutHtml.indexOf('OUR OFFICE LOCATION');
  const posHow = aboutHtml.indexOf('How We Work');
  const posWork = aboutHtml.indexOf('Our Work');
  assert(!aboutHtml.includes('Our Story'), 'About Us still contains Our Story!');
  assert(posLoc > 0 && posHow > posLoc && posWork > posHow, 'About Us section order incorrect!');
  assert(aboutHtml.includes('Thane%20MIDC%20Road%20No.%2022') && aboutHtml.includes('google.com/maps/dir/'), 'About Us missing office location map or directions link!');

  // Check Services page removed Specialization block
  const servicesHtml = fs.readFileSync(path.join(ROOT, 'services.html'), 'utf8');
  assert(!servicesHtml.includes('Specialization'), 'services.html still contains Specialization block!');

  // Check Contact page attachment field right below Project Description
  const contactHtml = fs.readFileSync(path.join(ROOT, 'contact.html'), 'utf8');
  assert(
    contactHtml.indexOf('id="projectDesc"') < contactHtml.indexOf('id="projectFiles"'),
    'Contact attachment field must be below Project Description'
  );
  console.log('   OK: All 9 public HTML pages verified.');

  // Backup existing dev data if any and clean after test
  const dataDir = path.join(ROOT, 'data');
  const dbFile = path.join(dataDir, 'local-dev-db.json');
  const hadDb = fs.existsSync(dbFile);
  const backupDb = hadDb ? fs.readFileSync(dbFile, 'utf8') : null;
  if (hadDb) fs.unlinkSync(dbFile);

  const server = createServer();
  await new Promise(resolve => server.listen(0, resolve));
  const port = server.address().port;
  const baseUrl = `http://localhost:${port}`;
  let cookieHeader = '';

  try {
    console.log(`3. Running full-stack API tests against ${baseUrl}...`);

    // 3a. Static & rewrite routes
    for (const route of ['/', '/services', '/services/panel-wiring', '/about', '/contact', '/admin']) {
      const r = await fetch(`${baseUrl}${route}`);
      assert.strictEqual(r.status, 200, `Route ${route} returned ${r.status}`);
    }

    // 3b. Protected admin route must reject unauthenticated requests
    const unauthRes = await fetch(`${baseUrl}/api/admin/dashboard`);
    assert.strictEqual(unauthRes.status, 401, 'Unauthenticated admin dashboard must return 401');

    // 3c. Public enquiry submission + multipart file attachment
    const enqRes = await fetch(`${baseUrl}/api/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Rohan Patil',
        companyName: 'Patil Automation Pvt Ltd',
        phoneNumber: '9876543210',
        emailAddress: 'rohan@example.com',
        serviceRequired: 'Panel Wiring',
        panelType: 'PLC Panel',
        quantity: '2 panels',
        contactMethod: 'WhatsApp',
        projectDesc: 'Need PLC control panel wiring and ferrule labelling for 2 panels.',
      }),
    });
    assert.strictEqual(enqRes.status, 201);
    const enqData = await enqRes.json();
    assert(enqData.enquiry.id && enqData.uploadToken);

    // Upload an attachment
    const fd = new FormData();
    fd.append('enquiryId', enqData.enquiry.id);
    fd.append('uploadToken', enqData.uploadToken);
    fd.append('file', new Blob(['%PDF-1.4 sample test drawing'], { type: 'application/pdf' }), 'panel-drawing.pdf');
    const upRes = await fetch(`${baseUrl}/api/enquiries/upload`, { method: 'POST', body: fd });
    assert.strictEqual(upRes.status, 201);
    const upData = await upRes.json();
    assert.strictEqual(upData.attachment.original_filename, 'panel-drawing.pdf');

    // 3d. Admin login
    const badLogin = await fetch(`${baseUrl}/api/admin/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', identifier: 'admin', password: 'WrongPassword' }),
    });
    assert.strictEqual(badLogin.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/admin/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', identifier: 'admin', password: 'TestPassword@123' }),
    });
    assert.strictEqual(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie');
    assert(setCookie && setCookie.includes('ye_admin_session='));
    cookieHeader = setCookie.split(';')[0];

    // 3e. Download attachment as authenticated admin
    const dlRes = await fetch(`${baseUrl}/api/admin/attachments?id=${upData.attachment.id}`, {
      headers: { Cookie: cookieHeader },
    });
    assert.strictEqual(dlRes.status, 200);
    const dlText = await dlRes.text();
    assert(dlText.includes('%PDF-1.4'));

    // 3f. Register employee & check auto-generated ID
    const empRes = await fetch(`${baseUrl}/api/admin/employees`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        name: 'Suresh Jadhav',
        age: 29,
        email: 'suresh@example.com',
        contact_number: '9820011223',
        job_role: 'Senior Panel Wireman',
        joining_date: '2025-04-01',
        monthly_basic_salary: 22000,
        travelling_allowance: 2000,
        working_hours_per_day: 8,
        overtime_wages_per_hour: 150,
        status: 'Active',
      }),
    });
    assert.strictEqual(empRes.status, 201);
    const empData = await empRes.json();
    assert.strictEqual(empData.employee.employee_code, 'YE-EMP-001');

    // 3g. Record monthly attendance & verify overtime payment calculation
    const attRes = await fetch(`${baseUrl}/api/admin/employees`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        action: 'save_attendance',
        employee_id: empData.employee.id,
        month: 11,
        year: 2026,
        total_working_days: 26,
        actual_working_hours: 208,
        overtime_hours: 12,
        travelling_allowance: 2000,
        other_allowances: 500,
        deductions: 300,
      }),
    });
    assert.strictEqual(attRes.status, 200);
    const attData = await attRes.json();
    assert.strictEqual(attData.attendance.overtime_payment, 1800); // 12 * 150 = 1800

    // 3h. Generate salary slip & verify Net Salary + duplicate protection + PDF generation
    const slipRes = await fetch(`${baseUrl}/api/admin/salary-slips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        employee_id: empData.employee.id,
        salary_month: 11,
        salary_year: 2026,
        other_allowances: 500,
        deductions: 300,
      }),
    });
    assert.strictEqual(slipRes.status, 201);
    const slipData = await slipRes.json();
    // Net = 22000 + 2000 + 1800 + 500 - 300 = 26000
    assert.strictEqual(slipData.slip.net_salary, 26000);

    // Duplicate check without confirmOverwrite must return 409
    const dupRes = await fetch(`${baseUrl}/api/admin/salary-slips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        employee_id: empData.employee.id,
        salary_month: 11,
        salary_year: 2026,
      }),
    });
    assert.strictEqual(dupRes.status, 409);

    // PDF export must return valid %PDF bytes
    const pdfRes = await fetch(`${baseUrl}/api/admin/salary-slips?action=pdf&id=${slipData.slip.id}`, {
      headers: { Cookie: cookieHeader },
    });
    assert.strictEqual(pdfRes.status, 200);
    assert.strictEqual(pdfRes.headers.get('content-type'), 'application/pdf');
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert(pdfBuf.slice(0, 4).toString('ascii') === '%PDF', 'Generated salary slip is not valid PDF');

    // 3i. Create task & check dashboard stats
    const taskRes = await fetch(`${baseUrl}/api/admin/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        title: 'Wire PLC I/O rack',
        task_date: new Date().toISOString().slice(0, 10),
        priority: 'High',
        status: 'Pending',
        assigned_employee_id: empData.employee.id,
      }),
    });
    assert.strictEqual(taskRes.status, 201);

    const dashRes = await fetch(`${baseUrl}/api/admin/dashboard`, { headers: { Cookie: cookieHeader } });
    assert.strictEqual(dashRes.status, 200);
    const dashData = await dashRes.json();
    assert.strictEqual(dashData.summary.totalEnquiries, 1);
    assert.strictEqual(dashData.summary.totalEmployees, 1);
    assert.strictEqual(dashData.summary.todaysTasks, 1);
    assert.strictEqual(dashData.serviceAnalysis[0].service, 'Panel Wiring');

    console.log('   OK: All API, auth, upload/download, employee, OT, PDF slip, task & dashboard checks passed!');
  } finally {
    server.close();
    // Clean up test DB artifacts
    if (fs.existsSync(dataDir)) {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
    if (hadDb && backupDb) {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(dbFile, backupDb, 'utf8');
    }
  }
}

runTests().catch(err => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
