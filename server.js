import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  initDb,
  getMembers,
  getMemberById,
  getMemberByNameIgnoreCase,
  createMember,
  getAllWishes,
  getWishRawById,
  createWish,
  updateWish,
  deleteWish,
  setWishReservation,
} from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3456;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        reject(new Error('Túl nagy kérés'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Érvénytelen JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getViewerId(req) {
  const header = req.headers['x-member-id'];
  const id = Number(header);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * Formats a wish row for the client.
 * IMPORTANT: Never exposes `reserved_by` to the client!
 * Only exposes `is_reserved` (boolean) and `reserved_by_me` (boolean).
 */
function sanitizeWish(row, viewerId) {
  return {
    id: row.id,
    member_id: row.member_id,
    member_name: row.member_name,
    member_avatar: row.member_avatar,
    member_color: row.member_color,
    title: row.title,
    description: row.description,
    url: row.url,
    price: row.price,
    occasion: row.occasion,
    priority: row.priority,
    is_reserved: row.reserved_by !== null && row.reserved_by !== undefined,
    reserved_by_me: viewerId !== null && row.reserved_by === viewerId,
    created_at: row.created_at,
  };
}

await initDb();

const sseClients = new Set();

function broadcastSync(scope = 'all') {
  const payload = `event: sync\ndata: ${JSON.stringify({ scope, ts: Date.now() })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

setInterval(() => {
  for (const client of sseClients) {
    try {
      client.write(': keepalive\n\n');
    } catch {
      sseClients.delete(client);
    }
  }
}, 25000).unref();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;
  const method = req.method;

  try {
    if (pathname === '/health' && method === 'GET') {
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/events' && method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('event: connected\ndata: {}\n\n');
      sseClients.add(res);
      req.on('close', () => {
        sseClients.delete(res);
      });
      return;
    }

    // --- API ROUTES ---
    if (pathname === '/api/members' && method === 'GET') {
      const members = await getMembers();
      return sendJson(res, 200, { members });
    }

    if (pathname === '/api/members' && method === 'POST') {
      const body = await readBody(req);
      const name = String(body.name || '').trim();
      const avatar = String(body.avatar || '🎁').trim().slice(0, 4) || '🎁';
      const color = String(body.color || '#C85A32').trim();

      if (!name || name.length > 40) {
        return sendJson(res, 400, { error: 'Add meg a családtag nevét (max. 40 karakter).' });
      }

      const existing = await getMemberByNameIgnoreCase(name);
      if (existing) {
        return sendJson(res, 409, { error: 'Ilyen nevű családtag már létezik.' });
      }

      const member = await createMember(name, avatar, color);
      broadcastSync('members');
      return sendJson(res, 201, { member });
    }

    if (pathname === '/api/wishes' && method === 'GET') {
      const viewerId = getViewerId(req);
      const rows = await getAllWishes();
      const wishes = rows.map((row) => sanitizeWish(row, viewerId));
      return sendJson(res, 200, { wishes });
    }

    if (pathname === '/api/wishes' && method === 'POST') {
      const viewerId = getViewerId(req);
      const body = await readBody(req);
      const memberId = Number(body.member_id || viewerId);
      const title = String(body.title || '').trim();
      const description = String(body.description || '').trim();
      const wishUrl = String(body.url || '').trim();
      const price = String(body.price || '').trim();
      const occasion = String(body.occasion || 'Általános').trim();
      const priority = ['nagyon', 'normál', 'apróság'].includes(body.priority) ? body.priority : 'normál';

      if (!memberId) {
        return sendJson(res, 400, { error: 'Válaszd ki, ki vagy a családtagok közül!' });
      }
      if (!title || title.length > 120) {
        return sendJson(res, 400, { error: 'A kívánság neve kötelező (max. 120 karakter).' });
      }
      if (wishUrl && !/^https?:\/\//i.test(wishUrl)) {
        return sendJson(res, 400, { error: 'A linknek http:// vagy https:// kezdetűnek kell lennie.' });
      }

      const member = await getMemberById(memberId);
      if (!member) {
        return sendJson(res, 404, { error: 'A kiválasztott családtag nem található.' });
      }

      const row = await createWish({
        memberId,
        title,
        description,
        url: wishUrl,
        price,
        occasion,
        priority,
      });

      broadcastSync('wishes');
      return sendJson(res, 201, { wish: sanitizeWish(row, viewerId) });
    }

    const wishMatch = pathname.match(/^\/api\/wishes\/(\d+)$/);
    if (wishMatch && method === 'PUT') {
      const wishId = Number(wishMatch[1]);
      const viewerId = getViewerId(req);
      const existing = await getWishRawById(wishId);

      if (!existing) {
        return sendJson(res, 404, { error: 'A kívánság nem található.' });
      }
      if (existing.member_id !== viewerId) {
        return sendJson(res, 403, { error: 'Csak a saját kívánságodat szerkesztheted.' });
      }

      const body = await readBody(req);
      const title = String(body.title ?? existing.title).trim();
      const description = String(body.description ?? existing.description).trim();
      const wishUrl = String(body.url ?? existing.url).trim();
      const price = String(body.price ?? existing.price).trim();
      const occasion = String(body.occasion ?? existing.occasion).trim();
      const priority = ['nagyon', 'normál', 'apróság'].includes(body.priority) ? body.priority : existing.priority;

      if (!title || title.length > 120) {
        return sendJson(res, 400, { error: 'A kívánság neve kötelező (max. 120 karakter).' });
      }
      if (wishUrl && !/^https?:\/\//i.test(wishUrl)) {
        return sendJson(res, 400, { error: 'A linknek http:// vagy https:// kezdetűnek kell lennie.' });
      }

      const row = await updateWish(wishId, {
        title,
        description,
        url: wishUrl,
        price,
        occasion,
        priority,
      });

      broadcastSync('wishes');
      broadcastSync('wishes');
      return sendJson(res, 200, { wish: sanitizeWish(row, viewerId) });
    }

    if (wishMatch && method === 'DELETE') {
      const wishId = Number(wishMatch[1]);
      const viewerId = getViewerId(req);
      const existing = await getWishRawById(wishId);

      if (!existing) {
        return sendJson(res, 404, { error: 'A kívánság nem található.' });
      }
      if (existing.member_id !== viewerId) {
        return sendJson(res, 403, { error: 'Csak a saját kívánságodat törölheted.' });
      }

      await deleteWish(wishId);
      broadcastSync('wishes');
      return sendJson(res, 200, { ok: true });
    }

    const reserveMatch = pathname.match(/^\/api\/wishes\/(\d+)\/reserve$/);
    if (reserveMatch && method === 'POST') {
      const wishId = Number(reserveMatch[1]);
      const viewerId = getViewerId(req);

      if (!viewerId) {
        return sendJson(res, 400, { error: 'Előbb válaszd ki a neved a fejlécben!' });
      }

      const viewer = await getMemberById(viewerId);
      if (!viewer) {
        return sendJson(res, 404, { error: 'A kiválasztott családtag nem található.' });
      }

      const existing = await getWishRawById(wishId);
      if (!existing) {
        return sendJson(res, 404, { error: 'A kívánság nem található.' });
      }

      if (existing.member_id === viewerId) {
        return sendJson(res, 400, { error: 'A saját kívánságodat nem tudod lefoglalni.' });
      }

      let row;
      if (existing.reserved_by === null || existing.reserved_by === undefined) {
        row = await setWishReservation(wishId, viewerId);
      } else if (existing.reserved_by === viewerId) {
        row = await setWishReservation(wishId, null);
      } else {
        return sendJson(res, 409, { error: 'Ezt a kívánságot már lefoglalta valaki a családból.' });
      }

      broadcastSync('wishes');
      return sendJson(res, 200, { wish: sanitizeWish(row, viewerId) });
    }

    // --- STATIC FILES ---
    let filePath = pathname === '/' ? '/index.html' : pathname;
    const safePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, '');
    const fullPath = path.join(PUBLIC_DIR, safePath);

    if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Nem található');
    }

    const ext = path.extname(fullPath);
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(fullPath).pipe(res);
  } catch (err) {
    console.error(err);
    sendJson(res, 500, { error: 'Szerverhiba történt.' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Családi Kívánságlista fut: http://localhost:${PORT}`);
});
