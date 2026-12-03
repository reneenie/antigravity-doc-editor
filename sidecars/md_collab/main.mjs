import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SidecarApp, Response } from 'sidecar_sdk';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = new SidecarApp();

function getAppDataDir() {
  const dataDir = process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR;
  if (dataDir) {
    for (let d = dataDir; d !== dirname(d); d = dirname(d)) {
      if (basename(d) === 'sidecar_data') {
        return dirname(d);
      }
    }
  }
  return join(homedir(), '.gemini', 'antigravity');
}

function getAllowedRoots() {
  const geminiRoot = join(homedir(), '.gemini');
  const appData = getAppDataDir();
  return [geminiRoot, appData].map((p) => {
    try { return realpathSync(p); } catch { return resolve(p); }
  });
}

function isAllowedMdPath(targetPath) {
  if (!targetPath || typeof targetPath !== 'string') return null;
  const resolved = resolve(targetPath);
  if (!resolved.endsWith('.md')) return null;
  const parentReal = (() => {
    try { return realpathSync(dirname(resolved)); } catch { return resolve(dirname(resolved)); }
  })();
  const candidate = join(parentReal, basename(resolved));
  const roots = getAllowedRoots();
  const ok = roots.some((r) => candidate === r || candidate.startsWith(r.endsWith(sep) ? r : r + sep));
  return ok ? candidate : null;
}

function listMdFiles(convId) {
  const appData = getAppDataDir();
  const files = [];
  const scanDir = (dir, group) => {
    if (!existsSync(dir)) return;
    try {
      for (const name of readdirSync(dir)) {
        if (!name.endsWith('.md') || name.endsWith('.baseline.md')) continue;
        const full = join(dir, name);
        try {
          const st = statSync(full);
          if (st.isFile()) {
            files.push({ path: full, name, group, mtime: st.mtimeMs, size: st.size });
          }
        } catch {}
      }
    } catch {}
  };

  if (convId) {
    scanDir(join(appData, 'brain', convId), 'Current Conversation');
  } else {
    // Fallback: scan recently modified conversations in brain/
    const brainDir = join(appData, 'brain');
    if (existsSync(brainDir)) {
      try {
        const convDirs = readdirSync(brainDir)
          .map((name) => {
            const p = join(brainDir, name);
            try { const st = statSync(p); return st.isDirectory() ? { name, p, mtime: st.mtimeMs } : null; } catch { return null; }
          })
          .filter(Boolean)
          .sort((a, b) => b.mtime - a.mtime)
          .slice(0, 8);
        for (const c of convDirs) {
          scanDir(c.p, `Conv ${c.name.slice(0, 8)}`);
        }
      } catch {}
    }
  }
  const scratchDir = join(appData, 'scratch');
  if (existsSync(scratchDir)) {
    scanDir(scratchDir, 'Scratch');
    try {
      for (const sub of readdirSync(scratchDir)) {
        const subDir = join(scratchDir, sub);
        try {
          if (statSync(subDir).isDirectory()) scanDir(subDir, `Scratch / ${sub}`);
        } catch {}
      }
    } catch {}
  }

  files.sort((a, b) => b.mtime - a.mtime);
  return files;
}

function commentsPathFor(mdPath) {
  return `${mdPath}.comments.json`;
}

function readComments(mdPath) {
  const cp = commentsPathFor(mdPath);
  if (!existsSync(cp)) return [];
  try {
    const raw = JSON.parse(readFileSync(cp, 'utf-8'));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

app.page('/', () => readFileSync(join(__dirname, 'index.html'), 'utf-8'));

app.api('/api/files', (data) => {
  const conv = data.conversationId || app.config.conversationId || '';
  return {
    conversationId: conv || null,
    files: listMdFiles(conv),
  };
}, 'GET');

app.api('/api/doc', (data) => {
  const safePath = isAllowedMdPath(data.path);
  if (!safePath) return new Response(JSON.stringify({ error: 'Invalid or disallowed path' }), { status: 400, contentType: 'application/json' });
  if (!existsSync(safePath)) return new Response(JSON.stringify({ error: 'File not found' }), { status: 404, contentType: 'application/json' });
  const content = readFileSync(safePath, 'utf-8');
  const comments = readComments(safePath);
  const st = statSync(safePath);
  return { path: safePath, name: basename(safePath), content, comments, mtime: st.mtimeMs };
}, 'GET');

app.api('/api/doc/save', (data) => {
  const safePath = isAllowedMdPath(data.path);
  if (!safePath) return new Response(JSON.stringify({ error: 'Invalid or disallowed path' }), { status: 400, contentType: 'application/json' });
  if (typeof data.content !== 'string') return new Response(JSON.stringify({ error: 'Missing content' }), { status: 400, contentType: 'application/json' });
  mkdirSync(dirname(safePath), { recursive: true });
  writeFileSync(safePath, data.content, 'utf-8');
  const st = statSync(safePath);
  return { ok: true, path: safePath, mtime: st.mtimeMs };
}, 'POST');

app.api('/api/doc/comments', (data) => {
  const safePath = isAllowedMdPath(data.path);
  if (!safePath) return new Response(JSON.stringify({ error: 'Invalid or disallowed path' }), { status: 400, contentType: 'application/json' });
  const comments = Array.isArray(data.comments) ? data.comments : [];
  writeFileSync(commentsPathFor(safePath), JSON.stringify(comments, null, 2), 'utf-8');
  return { ok: true, count: comments.length };
}, 'POST');

app.run();
