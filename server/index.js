import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const app = express();
const port = Number(process.env.PORT || 3001);
const root = path.dirname(fileURLToPath(import.meta.url));
const uploadDirectory = process.env.VERCEL === '1'
  ? path.join('/tmp', 'diario-universe-uploads')
  : path.join(root, 'uploads');
fs.mkdirSync(uploadDirectory, { recursive: true });

const { Pool } = pg;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});
let packageSchemaPromise;
let authSchemaPromise;

function ensurePackageSchema() {
  if (!packageSchemaPromise) {
    packageSchemaPromise = pool.query(`
      ALTER TABLE packages
      ADD COLUMN IF NOT EXISTS delivered_to_type VARCHAR(32) NULL
    `).catch((error) => {
      packageSchemaPromise = null;
      throw error;
    });
  }
  return packageSchemaPromise;
}

function normalizeLogin(value) {
  return String(value || '').trim().toLowerCase();
}

function hashInviteToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function issueAuthSession(user) {
  const token = randomBytes(32).toString('hex');
  authTokens.set(token, { user, expiresAt: Date.now() + (8 * 60 * 60 * 1000) });
  return { token, user };
}

function ensureAuthSchema() {
  if (!authSchemaPromise) {
    authSchemaPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          name VARCHAR(160) NOT NULL,
          login VARCHAR(160) NOT NULL UNIQUE,
          password_hash VARCHAR(255) NOT NULL,
          role VARCHAR(10) NOT NULL DEFAULT 'porter'
            CHECK (role IN ('porter', 'admin')),
          created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS user_invites (
          id SERIAL PRIMARY KEY,
          name VARCHAR(160) NOT NULL,
          login VARCHAR(160) NOT NULL UNIQUE,
          role VARCHAR(10) NOT NULL
            CHECK (role IN ('porter', 'admin')),
          token_hash VARCHAR(64) NOT NULL UNIQUE,
          expires_at TIMESTAMPTZ NOT NULL,
          accepted_at TIMESTAMPTZ NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);

      const legacyAccounts = [
        { login: process.env.AUTH_LOGIN, password: process.env.AUTH_PASSWORD, name: process.env.AUTH_NAME, role: 'porter' },
        { login: process.env.AUTH_ADMIN_LOGIN, password: process.env.AUTH_ADMIN_PASSWORD, name: process.env.AUTH_ADMIN_NAME, role: 'admin' },
      ].filter((account) => account.login && account.password);

      for (const account of legacyAccounts) {
        const login = normalizeLogin(account.login);
        const passwordHash = await bcrypt.hash(account.password, 12);
        await pool.query(`
          INSERT INTO users (name, login, password_hash, role)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (login) DO NOTHING
        `, [account.name?.trim() || 'Usuário', login, passwordHash, account.role]);
      }
    })().catch((error) => {
      authSchemaPromise = null;
      throw error;
    });
  }
  return authSchemaPromise;
}

const authTokens = new Map();

function requireAuth(req, res, next) {
  const token = req.get('authorization')?.replace(/^Bearer\s+/i, '');
  const session = token && authTokens.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    if (token) authTokens.delete(token);
    res.status(401).json({ error: 'Sessão inválida ou expirada.' });
    return;
  }
  req.authUser = session.user;
  next();
}

function requireAdmin(req, res, next) {
  if (req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Acesso permitido apenas para administradores.' });
    return;
  }
  next();
}

const imageExtensions = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDirectory,
    filename: (_req, file, callback) => callback(null, `${randomUUID()}${imageExtensions[file.mimetype]}`),
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!imageExtensions[file.mimetype]) {
      const error = new Error('Envie uma imagem JPG, PNG ou WEBP.');
      error.status = 400;
      callback(error);
      return;
    }
    callback(null, true);
  },
});

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(uploadDirectory));

app.post('/api/auth/login', async (req, res) => {
  try {
    await ensureAuthSchema();
    const login = normalizeLogin(req.body?.login);
    const password = String(req.body?.password || '');
    const { rows } = await pool.query(
      'SELECT id, name, login, password_hash, role FROM users WHERE login = $1',
      [login],
    );
    const account = rows[0];
    if (!account || !(await bcrypt.compare(password, account.password_hash))) {
      res.status(401).json({ error: 'Login ou senha inválidos.' });
      return;
    }
    const user = { id: account.id, name: account.name, login: account.login, role: account.role };
    res.json(issueAuthSession(user));
  } catch (error) {
    console.error('Could not authenticate:', error.message);
    res.status(503).json({ error: 'Autenticação indisponível.' });
  }
});

app.post('/api/auth/invite', requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureAuthSchema();
    const name = String(req.body?.name || '').trim();
    const login = normalizeLogin(req.body?.login);
    const role = req.body?.role;
    if (!name || !login || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login)) {
      res.status(400).json({ error: 'Informe nome e um e-mail válido.' });
      return;
    }
    if (!['porter', 'admin'].includes(role)) {
      res.status(400).json({ error: 'Papel inválido.' });
      return;
    }
    const existing = await pool.query('SELECT id FROM users WHERE login = $1', [login]);
    if (existing.rows.length) {
      res.status(409).json({ error: 'Já existe um usuário com este e-mail.' });
      return;
    }

    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + (48 * 60 * 60 * 1000));
    const { rows } = await pool.query(`
      INSERT INTO user_invites (name, login, role, token_hash, expires_at)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (login) DO UPDATE SET
        name = EXCLUDED.name,
        role = EXCLUDED.role,
        token_hash = EXCLUDED.token_hash,
        expires_at = EXCLUDED.expires_at,
        accepted_at = NULL,
        created_at = CURRENT_TIMESTAMP
      RETURNING id
    `, [name, login, role, hashInviteToken(token), expiresAt]);
    const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    res.status(201).json({
      invite: { id: rows[0].id, name, login, role, expires_at: expiresAt },
      invite_url: `${appUrl}/#convite=${token}`,
    });
  } catch (error) {
    console.error('Could not create invite:', error.message);
    res.status(500).json({ error: 'Não foi possível criar o convite.' });
  }
});

app.get('/api/auth/invite/:token', async (req, res) => {
  try {
    await ensureAuthSchema();
    const { rows } = await pool.query(`
      SELECT name, login, role, expires_at
      FROM user_invites
      WHERE token_hash = $1 AND accepted_at IS NULL
    `, [hashInviteToken(req.params.token)]);
    if (!rows.length) {
      res.status(404).json({ error: 'Convite inválido ou já utilizado.' });
      return;
    }
    if (new Date(rows[0].expires_at) <= new Date()) {
      res.status(410).json({ error: 'Este convite expirou.' });
      return;
    }
    res.json(rows[0]);
  } catch (error) {
    console.error('Could not load invite:', error.message);
    res.status(503).json({ error: 'Convite indisponível.' });
  }
});

app.post('/api/auth/accept-invite', async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    await ensureAuthSchema();
    const token = String(req.body?.token || '');
    const password = String(req.body?.password || '');
    if (password.length < 8) {
      res.status(400).json({ error: 'A senha deve ter pelo menos 8 caracteres.' });
      return;
    }
    await client.query('BEGIN');
    const { rows } = await client.query(`
      SELECT id, name, login, role, expires_at
      FROM user_invites
      WHERE token_hash = $1 AND accepted_at IS NULL
      FOR UPDATE
    `, [hashInviteToken(token)]);
    if (!rows.length) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Convite inválido ou já utilizado.' });
      return;
    }
    if (new Date(rows[0].expires_at) <= new Date()) {
      await client.query('ROLLBACK');
      res.status(410).json({ error: 'Este convite expirou.' });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const inserted = await client.query(`
      INSERT INTO users (name, login, password_hash, role)
      VALUES ($1, $2, $3, $4)
      RETURNING id, name, login, role
    `, [rows[0].name, rows[0].login, passwordHash, rows[0].role]);
    await client.query('UPDATE user_invites SET accepted_at = CURRENT_TIMESTAMP WHERE id = $1', [rows[0].id]);
    await client.query('COMMIT');
    res.json(issueAuthSession(inserted.rows[0]));
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    console.error('Could not accept invite:', error.message);
    res.status(error.code === '23505' ? 409 : 500).json({
      error: error.code === '23505' ? 'Este e-mail já possui uma conta.' : 'Não foi possível ativar a conta.',
    });
  } finally {
    if (client) client.release();
  }
});

app.get('/api/auth/users', requireAuth, requireAdmin, async (_req, res) => {
  try {
    await ensureAuthSchema();
    const users = await pool.query(`
      SELECT id, name, login, role, created_at
      FROM users
      ORDER BY name
    `);
    const invites = await pool.query(`
      SELECT id, name, login, role, expires_at, created_at
      FROM user_invites
      WHERE accepted_at IS NULL AND expires_at > CURRENT_TIMESTAMP
      ORDER BY created_at DESC
    `);
    res.json({ users: users.rows, invites: invites.rows });
  } catch (error) {
    console.error('Could not list users:', error.message);
    res.status(503).json({ error: 'Usuários indisponíveis.' });
  }
});

const fields = ['resident_name', 'unit', 'tracking_code', 'carrier', 'received_by', 'status', 'delivered_to_type'];

function packagePayload(body) {
  const payload = {};
  for (const field of fields) {
    if (body[field] !== undefined) payload[field] = body[field];
  }
  if (payload.resident_name !== undefined) payload.resident_name = String(payload.resident_name).trim();
  if (payload.unit !== undefined) payload.unit = String(payload.unit).trim();
  if (payload.status !== undefined && !['pending', 'delivered'].includes(payload.status)) {
    throw new Error('Status inválido.');
  }
  if (payload.delivered_to_type !== undefined
    && payload.delivered_to_type !== null
    && !['resident', 'visitor_employee'].includes(payload.delivered_to_type)) {
    throw new Error('Tipo de destinatário inválido.');
  }
  return payload;
}

function getOperationalDayKey(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now).map((part) => [part.type, part.value]),
  );
  const date = new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`);
  if (Number(parts.hour) < 7) date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    console.error('Database health check failed:', error.message);
    res.status(503).json({ error: 'Banco de dados indisponível.' });
  }
});

app.use('/api/packages', requireAuth, async (req, res, next) => {
  try {
    await ensurePackageSchema();
    next();
  } catch (error) {
    console.error('Could not prepare package schema:', error.message);
    res.status(503).json({ error: 'Banco de dados indisponível.' });
  }
});

app.get('/api/packages', async (req, res) => {
  try {
    const { from, to } = req.query;
    let sql = 'SELECT * FROM packages';
    const values = [];
    if (req.authUser.role === 'porter') {
      sql += ` WHERE received_at >= ($1::date + INTERVAL '7 hours') AT TIME ZONE 'America/Sao_Paulo'
               AND received_at < ($1::date + INTERVAL '1 day 7 hours') AT TIME ZONE 'America/Sao_Paulo'`;
      values.push(getOperationalDayKey());
    } else if (from && to) {
      sql += ' WHERE received_at >= $1::date AND received_at < ($2::date + INTERVAL \'1 day\')';
      values.push(from, to);
    }
    sql += ' ORDER BY received_at DESC, id DESC';
    const { rows } = await pool.query(sql, values);
    res.json(rows);
  } catch (error) {
    console.error('Could not list packages:', error.message);
    res.status(500).json({ error: 'Não foi possível carregar as encomendas.' });
  }
});

app.post('/api/packages', upload.single('photo'), async (req, res) => {
  try {
    const payload = packagePayload(req.body);
    if (!payload.resident_name || !payload.unit) {
      res.status(400).json({ error: 'Nome do morador e unidade são obrigatórios.' });
      return;
    }
    const photoPath = req.file ? `/uploads/${req.file.filename}` : null;
    const { rows } = await pool.query(
      `INSERT INTO packages (resident_name, unit, tracking_code, carrier, received_by, status, photo_path, delivered_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        payload.resident_name,
        payload.unit,
        payload.tracking_code || null,
        payload.carrier || null,
        payload.received_by || null,
        payload.status || 'pending',
        photoPath,
        payload.status === 'delivered' ? new Date() : null,
      ],
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    console.error('Could not create package:', error.message);
    const invalidPayload = ['Status inválido.', 'Tipo de destinatário inválido.'].includes(error.message);
    res.status(invalidPayload ? 400 : 500).json({ error: error.message || 'Não foi possível registrar a encomenda.' });
  }
});

app.patch('/api/packages/:id', upload.single('photo'), async (req, res) => {
  try {
    const payload = packagePayload(req.body);
    const updates = [];
    const values = [];
    for (const [field, value] of Object.entries(payload)) {
      updates.push(`${field} = $${values.length + 1}`);
      values.push(value || null);
    }
    if (req.file) {
      updates.push(`photo_path = $${values.length + 1}`);
      values.push(`/uploads/${req.file.filename}`);
    }
    if (payload.status === 'delivered') {
      updates.push('delivered_at = COALESCE(delivered_at, CURRENT_TIMESTAMP)');
    } else if (payload.status === 'pending') {
      updates.push('delivered_at = NULL');
    }
    if (!updates.length) {
      res.status(400).json({ error: 'Nenhuma alteração informada.' });
      return;
    }
    updates.push('updated_at = CURRENT_TIMESTAMP');
    values.push(req.params.id);
    const idPlaceholder = `$${values.length}`;
    const { rows } = await pool.query(
      `UPDATE packages SET ${updates.join(', ')} WHERE id = ${idPlaceholder} RETURNING *`,
      values,
    );
    if (!rows.length) {
      res.status(404).json({ error: 'Encomenda não encontrada.' });
      return;
    }
    res.json(rows[0]);
  } catch (error) {
    console.error('Could not update package:', error.message);
    const invalidPayload = ['Status inválido.', 'Tipo de destinatário inválido.'].includes(error.message);
    res.status(invalidPayload ? 400 : 500).json({ error: error.message || 'Não foi possível atualizar a encomenda.' });
  }
});

app.delete('/api/packages/:id', async (req, res) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM packages WHERE id = $1', [req.params.id]);
    if (!rowCount) {
      res.status(404).json({ error: 'Encomenda não encontrada.' });
      return;
    }
    res.status(204).end();
  } catch (error) {
    console.error('Could not delete package:', error.message);
    res.status(500).json({ error: 'Não foi possível excluir a encomenda.' });
  }
});

const webDirectory = path.join(root, '..', 'dist');
if (fs.existsSync(webDirectory)) {
  app.use(express.static(webDirectory));
  app.get('*', (_req, res) => res.sendFile(path.join(webDirectory, 'index.html')));
}

app.use((error, _req, res, _next) => {
  console.error('Request failed:', error.message);
  res.status(error.status || (error instanceof multer.MulterError ? 400 : 500)).json({ error: error.message || 'Erro interno do servidor.' });
});

if (process.env.VERCEL !== '1') {
  app.listen(port, () => {
    console.log(`Diario Universe API listening on http://localhost:${port}`);
  });
}

export default app;
