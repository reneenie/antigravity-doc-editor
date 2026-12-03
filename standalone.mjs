#!/usr/bin/env node
/**
 * Standalone local server for Antigravity Doc Editor.
 * Works with Claude Code, Cursor, or any terminal/local AI agent — zero dependencies.
 *
 * Usage:
 *   node standalone.mjs [dir_or_file] [--port 3456]
 */
import http from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const HTML_PATH = join(__dirname, 'sidecars', 'md_collab', 'index.html');

const args = process.argv.slice(2);
let port = 3456;
let targetArg = process.cwd();
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--port' && args[i + 1]) { port = Number(args[++i]) || 3456; }
  else if (!args[i].startsWith('--')) { targetArg = args[i]; }
}

const resolvedTarget = resolve(targetArg);
const isSingleFile = existsSync(resolvedTarget) && statSync(resolvedTarget).isFile();
const rootDir = isSingleFile ? dirname(resolvedTarget) : resolvedTarget;
const rootReal = (() => { try { return realpathSync(rootDir); } catch { return rootDir; } })();

function isAllowedMdPath(targetPath) {
  if (!targetPath || typeof targetPath !== 'string') return null;
  const r = resolve(targetPath);
  if (!r.endsWith('.md')) return null;
  const parentReal = (() => { try { return realpathSync(dirname(r)); } catch { return dirname(r); } })();
  const candidate = join(parentReal, basename(r));
  return (candidate === rootReal || candidate.startsWith(rootReal.endsWith(sep) ? rootReal : rootReal + sep)) ? candidate : null;
}

function listMdFiles() {
  if (isSingleFile && resolvedTarget.endsWith('.md')) {
    const st = statSync(resolvedTarget);
    return [{ path: resolvedTarget, name: basename(resolvedTarget), group: basename(rootDir), mtime: st.mtimeMs, size: st.size }];
  }
  const files = [];
  const walk = (dir, depth = 0) => {
    if (depth > 3 || !existsSync(dir)) return;
    let entries = [];
    try { entries = readdirSync(dir); } catch { return; }
    for (const name of entries) {
      if (name.startsWith('.') || name === 'node_modules') continue;
      const full = join(dir, name);
      let st;
      try { st = statSync(full); } catch { continue; }
      if (st.isDirectory()) walk(full, depth + 1);
      else if (st.isFile() && name.endsWith('.md') && !name.endsWith('.baseline.md')) {
        const relDir = dirname(full).slice(rootDir.length).replace(/^[/\\]/, '') || basename(rootDir);
        files.push({ path: full, name, group: relDir, mtime: st.mtimeMs, size: st.size });
      }
    }
  };
  walk(rootDir, 0);
  files.sort((a, b) => b.mtime - a.mtime);
  return files;
}

const commentsPathFor = (p) => `${p}.comments.json`;
const historyPathFor = (p) => `${p}.history.json`;

function readComments(p) {
  const cp = commentsPathFor(p);
  if (!existsSync(cp)) return [];
  try { const r = JSON.parse(readFileSync(cp, 'utf-8')); return Array.isArray(r) ? r : []; } catch { return []; }
}

function readHistory(p, fallbackContent = null) {
  const hp = historyPathFor(p);
  let list = [];
  if (existsSync(hp)) {
    try { const r = JSON.parse(readFileSync(hp, 'utf-8')); if (Array.isArray(r)) list = r; } catch {}
  }
  if (!list.length && typeof fallbackContent === 'string') {
    list = [{
      id: Date.now(), ts: Date.now(),
      time: new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
      label: '初始版本', content: fallbackContent,
    }];
    try { writeFileSync(hp, JSON.stringify(list, null, 2), 'utf-8'); } catch {}
  }
  return list;
}

function maybeAppendHistory(p, content, forceLabel = '') {
  const hp = historyPathFor(p);
  const list = readHistory(p, content);
  const last = list[list.length - 1];
  const now = Date.now();
  if (last && last.content === content) return list;
  if (!forceLabel && last && now - (last.ts || 0) < 60 * 1000) return list;
  list.push({
    id: now, ts: now,
    time: new Date(now).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
    label: forceLabel || '自动快照', content,
  });
  const trimmed = list.length > 15 ? [list[0], ...list.slice(-14)] : list;
  try { writeFileSync(hp, JSON.stringify(trimmed, null, 2), 'utf-8'); } catch {}
  return trimmed;
}

function readJsonBody(req) {
  return new Promise((res, rej) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 20 * 1024 * 1024) rej(new Error('Body too large')); });
    req.on('end', () => { try { res(raw ? JSON.parse(raw) : {}); } catch (e) { rej(e); } });
    req.on('error', rej);
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(readFileSync(HTML_PATH, 'utf-8'));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/files') {
      return sendJson(res, 200, { conversationId: null, files: listMdFiles() });
    }
    if (req.method === 'GET' && url.pathname === '/api/doc') {
      const safePath = isAllowedMdPath(url.searchParams.get('path'));
      if (!safePath) return sendJson(res, 400, { error: 'Invalid or disallowed path' });
      if (!existsSync(safePath)) return sendJson(res, 404, { error: 'File not found' });
      const content = readFileSync(safePath, 'utf-8');
      return sendJson(res, 200, {
        path: safePath, name: basename(safePath), content,
        comments: readComments(safePath), history: readHistory(safePath, content),
        mtime: statSync(safePath).mtimeMs,
      });
    }
    if (req.method === 'POST' && url.pathname === '/api/doc/save') {
      const data = await readJsonBody(req);
      const safePath = isAllowedMdPath(data.path);
      if (!safePath || typeof data.content !== 'string') return sendJson(res, 400, { error: 'Invalid request' });
      mkdirSync(dirname(safePath), { recursive: true });
      writeFileSync(safePath, data.content, 'utf-8');
      const history = maybeAppendHistory(safePath, data.content, typeof data.snapshotLabel === 'string' ? data.snapshotLabel : '');
      return sendJson(res, 200, { ok: true, path: safePath, mtime: statSync(safePath).mtimeMs, history });
    }
    if (req.method === 'POST' && url.pathname === '/api/doc/comments') {
      const data = await readJsonBody(req);
      const safePath = isAllowedMdPath(data.path);
      if (!safePath) return sendJson(res, 400, { error: 'Invalid path' });
      const comments = Array.isArray(data.comments) ? data.comments : [];
      writeFileSync(commentsPathFor(safePath), JSON.stringify(comments, null, 2), 'utf-8');
      return sendJson(res, 200, { ok: true, count: comments.length });
    }
    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { error: err.message });
  }
});

server.listen(port, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${port}/`;
  console.log(`Doc Editor running at ${url}`);
  console.log(`Root: ${rootDir}`);
  const openCmd = process.platform === 'darwin' ? `open "${url}"` : process.platform === 'win32' ? `start "" "${url}"` : `xdg-open "${url}"`;
  exec(openCmd, () => {});
});
