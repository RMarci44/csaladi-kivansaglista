import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const usePostgres = Boolean(process.env.DATABASE_URL);

let pool = null;
let sqlite = null;

export async function initDb() {
  if (usePostgres) {
    const { Pool } = await import('pg');
    const needsSsl = !process.env.DATABASE_URL.includes('localhost') && !process.env.DATABASE_URL.includes('127.0.0.1');
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: needsSsl ? { rejectUnauthorized: false } : false,
    });

    await pool.query(`
      CREATE TABLE IF NOT EXISTS members (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        avatar TEXT NOT NULL DEFAULT '🎁',
        color TEXT NOT NULL DEFAULT '#C85A32',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS wishes (
        id SERIAL PRIMARY KEY,
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        url TEXT DEFAULT '',
        price TEXT DEFAULT '',
        occasion TEXT NOT NULL DEFAULT 'Általános',
        priority TEXT NOT NULL DEFAULT 'normál',
        reserved_by INTEGER DEFAULT NULL REFERENCES members(id) ON DELETE SET NULL,
        reserved_at TIMESTAMPTZ DEFAULT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  } else {
    const { DatabaseSync } = await import('node:sqlite');
    const dataDir = path.join(__dirname, 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    sqlite = new DatabaseSync(path.join(dataDir, 'wishlist.db'));
    sqlite.exec(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        avatar TEXT NOT NULL DEFAULT '🎁',
        color TEXT NOT NULL DEFAULT '#C85A32',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS wishes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        url TEXT DEFAULT '',
        price TEXT DEFAULT '',
        occasion TEXT NOT NULL DEFAULT 'Általános',
        priority TEXT NOT NULL DEFAULT 'normál',
        reserved_by INTEGER DEFAULT NULL,
        reserved_at TEXT DEFAULT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
        FOREIGN KEY (reserved_by) REFERENCES members(id) ON DELETE SET NULL
      );
    `);
  }

  await seedIfEmpty();
}

async function seedIfEmpty() {
  const members = await getMembers();
  if (members.length > 0) return;

  const anya = await createMember('Anya', '🌷', '#C85A32');
  const apa = await createMember('Apa', '☕', '#3B6E8C');
  const lili = await createMember('Lili', '🎨', '#7A5C9E');
  const bence = await createMember('Bence', '🎧', '#3A7D5C');

  await createWish({
    memberId: anya.id,
    title: 'Kerámia teáskanna szett',
    description: 'Bézs vagy zsályazöld színben, 2-4 személyes méretben.',
    url: '',
    price: '~12 000 Ft',
    occasion: 'Karácsony',
    priority: 'nagyon',
    reservedBy: apa.id,
  });
  await createWish({
    memberId: anya.id,
    title: 'Puha kötött takaró',
    description: 'Krémfehér vagy meleg szürke, kanapéra olvasáshoz.',
    url: '',
    price: '~9 500 Ft',
    occasion: 'Karácsony',
    priority: 'normál',
  });
  await createWish({
    memberId: apa.id,
    title: 'Kávédaráló (kézi vagy elektromos)',
    description: 'Kotyogóshoz és filterkávéhoz is jó legyen, állítható őrlési finomsággal.',
    url: '',
    price: '~18 000 Ft',
    occasion: 'Karácsony',
    priority: 'nagyon',
  });
  await createWish({
    memberId: apa.id,
    title: 'Meleg gyapjú túrazokni (43-as)',
    description: '2-3 pár sötétkék vagy szürke színben.',
    url: '',
    price: '~5 000 Ft',
    occasion: 'Születésnap',
    priority: 'apróság',
    reservedBy: bence.id,
  });
  await createWish({
    memberId: lili.id,
    title: 'Akvarell festékkészlet (24 szín)',
    description: 'Fém dobozos, utazáshoz is kényelmes.',
    url: '',
    price: '~11 000 Ft',
    occasion: 'Karácsony',
    priority: 'nagyon',
  });
  await createWish({
    memberId: lili.id,
    title: 'Vászonkötéses vázlatfüzet (A4)',
    description: 'Vastagabb, 200g+ papírral, hogy ne üssön át a festék.',
    url: '',
    price: '~4 500 Ft',
    occasion: 'Általános',
    priority: 'normál',
  });
  await createWish({
    memberId: bence.id,
    title: 'Vezeték nélküli fülhallgató tok',
    description: 'Sötétzöld vagy fekete szilikon védőtok karabinerrel.',
    url: '',
    price: '~3 500 Ft',
    occasion: 'Karácsony',
    priority: 'apróság',
  });
  await createWish({
    memberId: bence.id,
    title: 'Társasjáték: Fedőnevek',
    description: 'Magyar nyelvű kiadás, családi estékre.',
    url: '',
    price: '~7 500 Ft',
    occasion: 'Karácsony',
    priority: 'normál',
    reservedBy: lili.id,
  });
}

export async function getMembers() {
  if (usePostgres) {
    const { rows } = await pool.query('SELECT id, name, avatar, color, created_at FROM members ORDER BY id ASC');
    return rows;
  }
  return sqlite.prepare('SELECT id, name, avatar, color, created_at FROM members ORDER BY id ASC').all();
}

export async function getMemberById(id) {
  if (usePostgres) {
    const { rows } = await pool.query('SELECT id, name, avatar, color, created_at FROM members WHERE id = $1', [id]);
    return rows[0] || null;
  }
  return sqlite.prepare('SELECT id, name, avatar, color, created_at FROM members WHERE id = ?').get(id) || null;
}

export async function getMemberByNameIgnoreCase(name) {
  if (usePostgres) {
    const { rows } = await pool.query('SELECT id FROM members WHERE LOWER(name) = LOWER($1)', [name]);
    return rows[0] || null;
  }
  return sqlite.prepare('SELECT id FROM members WHERE LOWER(name) = LOWER(?)').get(name) || null;
}

export async function createMember(name, avatar, color) {
  if (usePostgres) {
    const { rows } = await pool.query(
      'INSERT INTO members (name, avatar, color) VALUES ($1, $2, $3) RETURNING id, name, avatar, color, created_at',
      [name, avatar, color]
    );
    return rows[0];
  }
  const info = sqlite.prepare('INSERT INTO members (name, avatar, color) VALUES (?, ?, ?)').run(name, avatar, color);
  return sqlite.prepare('SELECT id, name, avatar, color, created_at FROM members WHERE id = ?').get(info.lastInsertRowid);
}

export async function getAllWishes() {
  if (usePostgres) {
    const { rows } = await pool.query(`
      SELECT w.*, m.name AS member_name, m.avatar AS member_avatar, m.color AS member_color
      FROM wishes w
      JOIN members m ON m.id = w.member_id
      ORDER BY w.created_at DESC, w.id DESC
    `);
    return rows;
  }
  return sqlite.prepare(`
    SELECT w.*, m.name AS member_name, m.avatar AS member_avatar, m.color AS member_color
    FROM wishes w
    JOIN members m ON m.id = w.member_id
    ORDER BY w.created_at DESC, w.id DESC
  `).all();
}

export async function getWishRawById(id) {
  if (usePostgres) {
    const { rows } = await pool.query('SELECT * FROM wishes WHERE id = $1', [id]);
    return rows[0] || null;
  }
  return sqlite.prepare('SELECT * FROM wishes WHERE id = ?').get(id) || null;
}

export async function getWishJoinedById(id) {
  if (usePostgres) {
    const { rows } = await pool.query(`
      SELECT w.*, m.name AS member_name, m.avatar AS member_avatar, m.color AS member_color
      FROM wishes w
      JOIN members m ON m.id = w.member_id
      WHERE w.id = $1
    `, [id]);
    return rows[0] || null;
  }
  return sqlite.prepare(`
    SELECT w.*, m.name AS member_name, m.avatar AS member_avatar, m.color AS member_color
    FROM wishes w
    JOIN members m ON m.id = w.member_id
    WHERE w.id = ?
  `).get(id) || null;
}

export async function createWish({ memberId, title, description = '', url = '', price = '', occasion = 'Általános', priority = 'normál', reservedBy = null }) {
  const reservedAt = reservedBy ? new Date().toISOString() : null;
  if (usePostgres) {
    const { rows } = await pool.query(`
      INSERT INTO wishes (member_id, title, description, url, price, occasion, priority, reserved_by, reserved_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING id
    `, [memberId, title, description, url, price, occasion, priority, reservedBy, reservedAt]);
    return getWishJoinedById(rows[0].id);
  }
  const info = sqlite.prepare(`
    INSERT INTO wishes (member_id, title, description, url, price, occasion, priority, reserved_by, reserved_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(memberId, title, description, url, price, occasion, priority, reservedBy, reservedAt);
  return getWishJoinedById(info.lastInsertRowid);
}

export async function updateWish(id, { title, description, url, price, occasion, priority }) {
  if (usePostgres) {
    await pool.query(`
      UPDATE wishes
      SET title = $1, description = $2, url = $3, price = $4, occasion = $5, priority = $6
      WHERE id = $7
    `, [title, description, url, price, occasion, priority, id]);
  } else {
    sqlite.prepare(`
      UPDATE wishes
      SET title = ?, description = ?, url = ?, price = ?, occasion = ?, priority = ?
      WHERE id = ?
    `).run(title, description, url, price, occasion, priority, id);
  }
  return getWishJoinedById(id);
}

export async function deleteWish(id) {
  if (usePostgres) {
    await pool.query('DELETE FROM wishes WHERE id = $1', [id]);
  } else {
    sqlite.prepare('DELETE FROM wishes WHERE id = ?').run(id);
  }
}

export async function setWishReservation(id, reservedBy) {
  const reservedAt = reservedBy ? new Date().toISOString() : null;
  if (usePostgres) {
    await pool.query('UPDATE wishes SET reserved_by = $1, reserved_at = $2 WHERE id = $3', [reservedBy, reservedAt, id]);
  } else {
    sqlite.prepare('UPDATE wishes SET reserved_by = ?, reserved_at = ? WHERE id = ?').run(reservedBy, reservedAt, id);
  }
  return getWishJoinedById(id);
}
