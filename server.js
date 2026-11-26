// 프로젝션 매핑 서버 — 조작 화면 / 출력(프로젝터) 화면 / 상태 저장 / 미디어 업로드
// 실행: node mapping/server.js → 조작 http://localhost:8091 · 출력 http://localhost:8091/output
// 의존성 없음 (Node 내장 모듈만).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeline, Transform } = require('stream');

const PORT = Number(process.env.PORT) || 8091;
const ROOT = path.join(__dirname, 'public');
// MAPPING_DATA 로 저장 폴더를 바꿀 수 있음 (시험용으로 진짜 매핑을 건드리지 않게)
const DATA_DIR = process.env.MAPPING_DATA ? path.resolve(process.env.MAPPING_DATA) : path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
const STATE_LIMIT = 4 * 1024 * 1024;   // 4 MB
const MEDIA_LIMIT = 1024 * 1024 * 1024; // 1 GB

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']);
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', 'm4v']);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8', '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.wasm': 'application/wasm', '.riv': 'application/octet-stream',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
};

// ── 상태 ──
let state = null;
let stateFrom = ''; // 지금 상태를 보낸 클라이언트 (rev 동점 판정용, 메모리에만)
try {
  state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
} catch (err) {
  if (err.code !== 'ENOENT') console.warn('mapping: state.json 을 읽지 못해 새로 시작합니다 —', err.message);
}

function saveState() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${STATE_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, STATE_FILE); // 원자적 교체
}

// ── SSE ──
const clients = new Set();
function broadcast(type, data) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}

// ── 공용 ──
// 본문 읽기. 한도를 넘으면 버리면서 끝까지 받은 뒤 TOO_BIG (413 응답을 보낼 수 있게). 아주 크면 끊음.
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let parts = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        parts = null;
        if (size > limit * 4) req.destroy();
      } else if (parts) parts.push(c);
    });
    req.on('end', () => {
      if (!parts) reject(Object.assign(new Error('too big'), { code: 'TOO_BIG' }));
      else resolve(Buffer.concat(parts).toString('utf8'));
    });
    req.on('error', reject);
    req.on('close', () => { if (!req.complete) reject(new Error('aborted')); });
  });
}

function json(res, code, obj) {
  if (res.headersSent) return res.end();
  res.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

// ── 미디어 ──
function mediaKind(name) {
  const ext = path.extname(name).slice(1).toLowerCase();
  return IMAGE_EXT.has(ext) ? 'image' : VIDEO_EXT.has(ext) ? 'video' : null;
}

function listMedia() {
  let names = [];
  try { names = fs.readdirSync(MEDIA_DIR); } catch { return []; }
  const out = [];
  for (const name of names) {
    if (name.startsWith('.')) continue;
    const type = mediaKind(name);
    if (!type) continue;
    try {
      const st = fs.statSync(path.join(MEDIA_DIR, name));
      if (st.isFile()) out.push({ name, size: st.size, type });
    } catch { /* 지워지는 중 */ }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
}

// 파일 이름 정리: 경로 제거, 금지 문자·앞쪽 점 제거, 한글 유지, 길이 제한
function sanitizeName(raw) {
  let n = String(raw || '').normalize('NFC');
  n = n.split(/[\\/]/).pop() || '';
  n = n.replace(/[/\\:*?"<>|\u0000-\u001f\u007f]/g, '');
  n = n.replace(/^[.\s]+/, '').trim();
  const ext = path.extname(n);
  let base = n.slice(0, n.length - ext.length).trim();
  if (!base) return '';
  while (base && Buffer.byteLength(base + ext) > 200) base = Array.from(base).slice(0, -1).join('');
  return base + ext;
}

// 같은 이름이 있으면 "이름 (2).ext", "(3)"… — link() 로 원자적으로 자리 잡기
function claimName(tmp, name) {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  for (let i = 1; i < 10000; i++) {
    const cand = i === 1 ? name : `${base} (${i})${ext}`;
    const dest = path.join(MEDIA_DIR, cand);
    try {
      fs.linkSync(tmp, dest);
      fs.rmSync(tmp, { force: true });
      return cand;
    } catch (err) {
      if (err.code === 'EEXIST') continue;
      // link 를 못 쓰는 파일시스템이면 존재 확인 후 rename
      if (fs.existsSync(dest)) continue;
      fs.renameSync(tmp, dest);
      return cand;
    }
  }
  throw new Error('no free name');
}

function handleUpload(req, res) {
  let raw = req.headers['x-filename'];
  if (!raw) return json(res, 400, { error: 'X-Filename 헤더가 필요합니다' });
  try { raw = decodeURIComponent(raw); } catch { return json(res, 400, { error: '파일 이름을 읽을 수 없습니다' }); }
  const clean = sanitizeName(raw);
  if (!clean || !mediaKind(clean)) {
    return json(res, 415, { error: '지원하지 않는 형식입니다 (이미지: png jpg gif webp svg · 영상: mp4 webm mov m4v)' });
  }
  const len = Number(req.headers['content-length']);
  if (Number.isFinite(len) && len > MEDIA_LIMIT) {
    res.writeHead(413, { 'Content-Type': MIME['.json'], Connection: 'close' });
    res.end(JSON.stringify({ error: '파일이 너무 큽니다 (최대 1GB)' }), () => req.destroy());
    return;
  }
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  const tmp = path.join(MEDIA_DIR, `.upload-${crypto.randomBytes(6).toString('hex')}.part`);
  let size = 0;
  const limiter = new Transform({
    transform(chunk, _enc, cb) {
      size += chunk.length;
      if (size > MEDIA_LIMIT) cb(Object.assign(new Error('too big'), { code: 'TOO_BIG' }));
      else cb(null, chunk);
    },
  });
  pipeline(req, limiter, fs.createWriteStream(tmp, { flags: 'wx' }), (err) => {
    if (err) {
      fs.rm(tmp, { force: true }, () => {});
      if (err.code === 'TOO_BIG') return json(res, 413, { error: '파일이 너무 큽니다 (최대 1GB)' });
      return json(res, 400, { error: '업로드가 중간에 끊겼습니다' });
    }
    let name;
    try {
      name = claimName(tmp, clean);
    } catch (e) {
      fs.rm(tmp, { force: true }, () => {});
      return json(res, 500, { error: '저장하지 못했습니다' });
    }
    broadcast('media', listMedia());
    json(res, 200, { name });
  });
}

// 미디어 경로의 이름 확인 (하위 폴더·숨김 파일 금지)
function mediaPath(name) {
  if (!name || /[/\\]/.test(name) || name.startsWith('.') || name.includes('\0')) return null;
  return path.join(MEDIA_DIR, name);
}

// ── 파일 보내기 (Range 지원 → 영상 탐색/반복 재생) ──
function parseRange(h, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(h).trim());
  if (!m || (m[1] === '' && m[2] === '')) return null; // 여러 구간 등 → 무시하고 전체 전송
  let start, end;
  if (m[1] === '') {
    const n = Number(m[2]);
    if (n === 0) return -1;
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return -1;
  return { start, end };
}

function sendFile(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': MIME['.txt'] });
      return res.end('not found');
    }
    const size = st.size;
    const headers = {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Last-Modified': st.mtime.toUTCString(),
      'Accept-Ranges': 'bytes',
    };
    const head = req.method === 'HEAD';
    const range = req.headers.range;
    if (range) {
      const r = parseRange(range, size);
      if (r === -1) {
        res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` });
        return res.end();
      }
      if (r) {
        res.writeHead(206, { ...headers, 'Content-Range': `bytes ${r.start}-${r.end}/${size}`, 'Content-Length': r.end - r.start + 1 });
        if (head) return res.end();
        return pipeline(fs.createReadStream(file, { start: r.start, end: r.end }), res, () => {});
      }
    }
    const ims = Date.parse(req.headers['if-modified-since'] || '');
    if (!range && Number.isFinite(ims) && Math.floor(st.mtimeMs / 1000) * 1000 <= ims) {
      res.writeHead(304, headers);
      return res.end();
    }
    res.writeHead(200, { ...headers, 'Content-Length': size });
    if (head) return res.end();
    pipeline(fs.createReadStream(file), res, () => {});
  });
}

// ── 라우팅 ──
async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
  if (p.includes('\0')) { res.writeHead(400); return res.end(); }
  const m = req.method;

  if (p === '/api/state') {
    if (m === 'GET') return json(res, 200, state);
    if (m === 'PUT') {
      let body;
      try { body = await readBody(req, STATE_LIMIT); } catch (err) {
        return json(res, err.code === 'TOO_BIG' ? 413 : 400, { error: err.code === 'TOO_BIG' ? '상태가 너무 큽니다' : '요청을 읽지 못했습니다' });
      }
      let msg;
      try { msg = JSON.parse(body); } catch { return json(res, 400, { error: 'JSON 형식이 아닙니다' }); }
      const s = msg && msg.state;
      if (!s || typeof s !== 'object' || Array.isArray(s)) return json(res, 400, { error: 'state 가 없습니다' });
      const from = typeof msg.from === 'string' ? msg.from : '';
      // 오래된 상태로 덮어쓰지 않기: rev 가 낮으면 거절, 같으면 클라이언트와 같은 규칙(from 이 큰 쪽)으로.
      // 409 에 지금 상태를 실어 보내면 클라이언트가 그걸 받아 맞춘다.
      if (state && typeof state === 'object') {
        const cur = Number(state.rev) || 0, nr = Number(s.rev) || 0;
        if (nr < cur || (nr === cur && from < stateFrom)) {
          return json(res, 409, { error: '더 새로운 상태가 이미 저장되어 있습니다', state, from: stateFrom });
        }
      }
      const prev = state, prevFrom = stateFrom;
      state = s;
      stateFrom = from;
      try { saveState(); } catch (err) {
        state = prev; stateFrom = prevFrom;
        console.error('mapping: 상태 저장 실패', err);
        return json(res, 500, { error: '디스크에 저장하지 못했습니다' });
      }
      broadcast('state', { state, from });
      return json(res, 200, { ok: true, rev: Number(state.rev) || 0 });
    }
    return json(res, 405, { error: 'method not allowed' });
  }

  if (p === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 2000\n\n');
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clearInterval(ping); clients.delete(res); });
    return;
  }

  if (p === '/api/media') {
    if (m === 'GET') return json(res, 200, listMedia());
    if (m === 'POST') return handleUpload(req, res);
    return json(res, 405, { error: 'method not allowed' });
  }

  if (p.startsWith('/api/media/')) {
    if (m !== 'DELETE') return json(res, 405, { error: 'method not allowed' });
    if (!isLocal(req)) return json(res, 403, { error: '이 컴퓨터에서만 지울 수 있습니다' });
    const file = mediaPath(p.slice('/api/media/'.length));
    if (!file) return json(res, 400, { error: '잘못된 이름' });
    try { fs.unlinkSync(file); } catch (err) {
      return json(res, err.code === 'ENOENT' ? 404 : 500, { error: err.code === 'ENOENT' ? '없는 파일' : '지우지 못했습니다' });
    }
    broadcast('media', listMedia());
    return json(res, 200, { ok: true });
  }

  if (p.startsWith('/api/')) return json(res, 404, { error: 'not found' });

  if (m !== 'GET' && m !== 'HEAD') { res.writeHead(405); return res.end(); }

  if (p.startsWith('/media/')) {
    const file = mediaPath(p.slice('/media/'.length));
    if (!file) { res.writeHead(404); return res.end(); }
    return sendFile(req, res, file);
  }

  // 정적 파일
  const rel = p === '/' ? '/index.html' : p === '/output' ? '/output.html' : p;
  const file = path.resolve(ROOT, '.' + rel);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  return sendFile(req, res, file);
}

const server = http.createServer({ requestTimeout: 60 * 60 * 1000 }, (req, res) => {
  handle(req, res).catch((err) => {
    console.error('mapping:', err);
    if (!res.headersSent) json(res, 500, { error: 'server error' });
    else res.destroy();
  });
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') console.error(`mapping: 포트 ${PORT} 이(가) 이미 쓰이는 중입니다 — 다른 포트: PORT=8092 node mapping/server.js`);
  else console.error('mapping:', err);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`mapping: 조작 http://localhost:${PORT}  ·  출력 http://localhost:${PORT}/output`);
});
