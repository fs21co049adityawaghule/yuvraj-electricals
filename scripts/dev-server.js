'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const PORT = Number(process.env.PORT || 3000);

// Load .env.local if present
const envLocalPath = path.join(ROOT, '.env.local');
if (fs.existsSync(envLocalPath)) {
  fs.readFileSync(envLocalPath, 'utf8')
    .split(/\r?\n/)
    .forEach(line => {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line.trim());
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
      }
    });
}

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const REWRITES = {
  '/services': '/services.html',
  '/services/panel-wiring': '/service-panel-wiring.html',
  '/services/panel-assembly': '/service-panel-assembly.html',
  '/services/busbar-assembly': '/service-busbar-assembly.html',
  '/services/door-cutout-glass-fitting': '/service-door-cutout.html',
  '/services/panel-fabrication': '/service-panel-fabrication.html',
  '/about': '/about.html',
  '/contact': '/contact.html',
  '/admin': '/admin/index.html',
  '/admin/': '/admin/index.html',
  '/admin/login': '/admin/index.html',
};

const API_ROUTES = {
  '/api/health': () => require(path.join(ROOT, 'api/health.js')),
  '/api/enquiries': () => require(path.join(ROOT, 'api/enquiries.js')),
  '/api/enquiries/upload': () => require(path.join(ROOT, 'api/enquiries-upload.js')),
  '/api/enquiries-upload': () => require(path.join(ROOT, 'api/enquiries-upload.js')),
  '/api/admin/auth': () => require(path.join(ROOT, 'api/admin/auth.js')),
  '/api/admin/dashboard': () => require(path.join(ROOT, 'api/admin/dashboard.js')),
  '/api/admin/enquiries': () => require(path.join(ROOT, 'api/admin/enquiries.js')),
  '/api/admin/attachments': () => require(path.join(ROOT, 'api/admin/attachments.js')),
  '/api/admin/tasks': () => require(path.join(ROOT, 'api/admin/tasks.js')),
  '/api/admin/employees': () => require(path.join(ROOT, 'api/admin/employees.js')),
  '/api/admin/salary-slips': () => require(path.join(ROOT, 'api/admin/salary-slips.js')),
  '/api/admin/settings': () => require(path.join(ROOT, 'api/admin/settings.js')),
};

function createServer() {
  return http.createServer(async (req, res) => {
    const urlObj = new URL(req.url, `http://localhost:${PORT}`);
    let pathname = decodeURIComponent(urlObj.pathname);

    if (API_ROUTES[pathname]) {
      try {
        const handler = API_ROUTES[pathname]();
        await handler(req, res);
      } catch (err) {
        console.error('Server error:', err);
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: err.message || 'Internal Server Error' }));
      }
      return;
    }

    if (pathname === '/') pathname = '/index.html';
    if (REWRITES[pathname]) pathname = REWRITES[pathname];

    const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    let filePath = path.join(ROOT, safePath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      if (fs.existsSync(filePath + '.html')) {
        filePath += '.html';
      } else {
        res.statusCode = 404;
        res.end('Not Found');
        return;
      }
    }

    const ext = path.extname(filePath).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_MAP[ext] || 'application/octet-stream');
    fs.createReadStream(filePath).pipe(res);
  });
}

if (require.main === module) {
  if (!process.env.SUPABASE_URL && !process.env.ALLOW_LOCAL_DEV_STORE) {
    process.env.ALLOW_LOCAL_DEV_STORE = 'true';
  }
  const server = createServer();
  server.listen(PORT, () => {
    console.log(`Yuvraj Electricals dev server running at http://localhost:${PORT}`);
  });
}

module.exports = { createServer };
