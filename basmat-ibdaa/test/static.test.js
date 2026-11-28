'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

let child;
after(() => { if (child) child.kill(); });
test('serves only public files and returns maintenance when DB is unavailable', async () => {
  const port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.once('error', reject);
    socket.listen(0, '127.0.0.1', () => { const p = socket.address().port; socket.close(() => resolve(p)); });
  });
  child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, PORT: String(port), HOST: '127.0.0.1', SUPABASE_URL: 'http://127.0.0.1:1',
    SUPABASE_SERVICE_KEY: 'test-only', PORTAL_SECRET: 'test-only', HASH_PEPPER: 'test-only'
  }});
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Server startup timeout')), 5000);
    child.once('error', e => { clearTimeout(timeout); reject(e); });
    child.once('exit', code => { clearTimeout(timeout); reject(new Error(`Server exited: ${code}`)); });
    child.stdout.once('data', () => { clearTimeout(timeout); resolve(); });
  });
  for (const [route, expected] of [
    ['/', 200], ['/login.html', 200], ['/assets/css/portal.css', 200], ['/assets/fonts/fonts.css', 200],
    ['/server.js', 404], ['/env.example', 404], ['/.env', 404], ['/migrations/0001_full_schema.sql', 404], ['/api/health', 503]
  ]) {
    const response = await fetch(`http://127.0.0.1:${port}${route}`);
    assert.equal(response.status, expected, route);
    if (route === '/api/health') assert.equal((await response.json()).db, 'down');
  }
});
