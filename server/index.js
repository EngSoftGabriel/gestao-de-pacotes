import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import pg from 'pg';
import path from 'node:path';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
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

const authTokens = new Map();
const authAccounts = [
  {
    login: process.env.AUTH_LOGIN?.trim(),
    password: process.env.AUTH_PASSWORD,
    name: process.env.AUTH_NAME?.trim() || 'Usuário',
    role: 'porter',
  },
  {
    login: process.env.AUTH_ADMIN_LOGIN?.trim(),
    password: process.env.AUTH_ADMIN_PASSWORD,
    name: process.env.AUTH_ADMIN_NAME?.trim() || 'Administrador',
    role: 'admin',
  },
].filter((account) => account.login && account.password);

function credentialsEqual(left, right) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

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

app.post('/api/auth/login', (req, res) => {
  if (!authAccounts.length) {
    res.status(503).json({ error: 'A autenticação ainda não foi configurada no servidor.' });
    return;
  }
  const login = String(req.body?.login || '').trim();
  const password = String(req.body?.password || '');
  const account = authAccounts.find((candidate) =>
    credentialsEqual(login, candidate.login) && credentialsEqual(password, candidate.password),
  );
  if (!account) {
    res.status(401).json({ error: 'Login ou senha inválidos.' });
    return;
  }
  const token = randomBytes(32).toString('hex');
  const user = { name: account.name, login: account.login, role: account.role };
  authTokens.set(token, { user, expiresAt: Date.now() + (8 * 60 * 60 * 1000) });
  res.json({ token, user });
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
