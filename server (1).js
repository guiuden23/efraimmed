'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream');

const root = path.resolve(__dirname, 'dist');
const { setting, requireSecret, json } = require('./common');
const control = require('./control');
requireSecret();
const host = setting('HOST', '127.0.0.1');
const port = Number(setting('PORT', 3000));
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2'
};

function error(res, code, message) {
  res.writeHead(code, {'Content-Type': 'text/plain; charset=utf-8'});
  res.end(message);
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('Porta inválida. Informe um número entre 1 e 65535.');
  process.exit(1);
}

if (!fs.existsSync(path.join(root, 'index.html'))) {
  console.error('Não foi possível localizar dist/index.html. Extraia todos os arquivos do ZIP.');
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  let apiPath;
  try { apiPath = new URL(req.url, 'http://localhost').pathname; } catch { return error(res, 400, 'Endereço inválido.'); }
  if (apiPath.startsWith('/api/')) {
    try { await control(req, res, apiPath); } catch (e) { console.error(e.message); if (!res.headersSent) json(res,e.status||500,{error:e.status?e.message:'Falha interna'}); }
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return error(res, 405, 'Método não permitido.');
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (pathname.includes('\0') || pathname.includes('\\')) throw new Error('Invalid path');
  } catch {
    return error(res, 400, 'Endereço inválido.');
  }


  const filename = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  const relative = path.relative(root, filename);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    return error(res, 403, 'Acesso negado.');
  }

  fs.stat(filename, (err, stat) => {
    if (err || !stat.isFile()) return error(res, 404, 'Arquivo não encontrado.');
    res.writeHead(200, {
      'Content-Type': mime[path.extname(filename).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache'
    });
    if (req.method === 'HEAD') return res.end();
    pipeline(fs.createReadStream(filename), res, () => {});
  });
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error('A porta ' + port + ' já está em uso. Feche o outro servidor ou escolha outra porta.');
  } else {
    console.error('Falha ao iniciar: ' + err.message);
  }
  process.exitCode = 1;
});

server.listen(port, host, () => {
  console.log('\n efraimmed está rodando!');
  console.log(' Abra: http://' + host + ':' + port);
  console.log(' Pressione Ctrl+C para encerrar.\n');
});
