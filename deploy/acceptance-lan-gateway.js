'use strict';

// LAN-only HTTP gateway for WeChat test-account device acceptance.
// It forwards only mini-program APIs and public images. It never exposes the
// admin/auth-password/registration routes or the database.
const http = require('node:http');
const {URL} = require('node:url');

const HOST = String(process.env.GATEWAY_HOST || '0.0.0.0');
const PORT = Number(process.env.GATEWAY_PORT || 8080);
const TARGET_HOST = String(process.env.GATEWAY_TARGET_HOST || '127.0.0.1');
const TARGET_PORT = Number(process.env.GATEWAY_TARGET_PORT || 5199);

function allowed(method, pathname) {
  if (pathname === '/api/miniprogram' || pathname.startsWith('/api/miniprogram/')) return true;
  if (method === 'POST' && (pathname === '/api/auth/wechat-login' || pathname === '/api/auth/wechat-phone-login')) return true;
  if (method === 'POST' && pathname === '/api/auth/logout') return true;
  if (method === 'GET' && (pathname.startsWith('/api/registration-photo/') || pathname.startsWith('/uploads/'))) return true;
  return false;
}

function deny(res, status, code) {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify({ok: false, code, error: 'Not found'}));
}

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = new URL(req.url || '/', 'http://gateway.invalid').pathname;
  } catch (error) {
    deny(res, 400, 'BAD_URL');
    return;
  }
  if (/\.\.|%2e|%2f/i.test(req.url || '') || !allowed(req.method, pathname)) {
    deny(res, 404, 'NOT_FOUND');
    return;
  }
  const headers = Object.assign({}, req.headers, {host: req.headers.host || `${TARGET_HOST}:${TARGET_PORT}`});
  const upstream = http.request({
    host: TARGET_HOST,
    port: TARGET_PORT,
    method: req.method,
    path: req.url,
    headers
  }, (response) => {
    res.writeHead(response.statusCode || 502, response.headers);
    response.pipe(res);
  });
  upstream.on('error', () => {
    if (!res.headersSent) deny(res, 502, 'UPSTREAM_UNAVAILABLE');
    else res.destroy();
  });
  req.pipe(upstream);
});

server.on('clientError', (error, socket) => {
  socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});

server.listen(PORT, HOST, () => {
  console.log(`LAN acceptance gateway listening on ${HOST}:${PORT} -> ${TARGET_HOST}:${TARGET_PORT}`);
});
