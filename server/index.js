import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import mysql from 'mysql2/promise';
import path from 'node:path';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const app = express();
const port = Number(process.env.PORT || 3001);
const root = path.dirname(fileURLToPath(import.meta.url));
const uploadDirectory = process.env.VERCEL === '1'
  ? path.join('/tmp', 'package-universe-uploads')
  : path.join(root, 'uploads');
fs.mkdirSync(uploadDirectory, { recursive: true });

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'package_universe',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
});

const authTokens = new Map();
const authLogin = process.env.AUTH_LOGIN?.trim();
const authPassword = process.env.AUTH_PASSWORD;
const authName = process.env.AUTH_NAME?.trim() || 'Usuário';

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
  if (!authLogin || !authPassword) {
    res.status(503).json({ error: 'A autenticação ainda não foi configurada no servidor.' });
    return;
  }
  const login = String(req.body?.login || '').trim();
  const password = String(req.body?.password || '');
  if (!credentialsEqual(login, authLogin) || !credentialsEqual(password, authPassword)) {
    res.status(401).json({ error: 'Login ou senha inválidos.' });
    return;
  }
  const token = randomBytes(32).toString('hex');
  authTokens.set(token, { user: { name: authName, login: authLogin }, expiresAt: Date.now() + (8 * 60 * 60 * 1000) });
  res.json({ token, user: { name: authName, login: authLogin } });
});

const fields = ['resident_name', 'unit', 'tracking_code', 'carrier', 'received_by', 'status'];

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
  return payload;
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

app.use('/api/packages', requireAuth);

app.get('/api/packages', async (req, res) => {
  try {
    const { from, to } = req.query;
    let sql = 'SELECT * FROM packages';
    const values = [];
    if (from && to) {
      sql += ' WHERE received_at >= ? AND received_at < DATE_ADD(?, INTERVAL 1 DAY)';
      values.push(from, to);
    }
    sql += ' ORDER BY received_at DESC, id DESC';
    const [rows] = await pool.query(sql, values);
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
    const [result] = await pool.execute(
      `INSERT INTO packages (resident_name, unit, tracking_code, carrier, received_by, status, photo_path, delivered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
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
    const [rows] = await pool.execute('SELECT * FROM packages WHERE id = ?', [result.insertId]);
    res.status(201).json(rows[0]);
  } catch (error) {
    console.error('Could not create package:', error.message);
    res.status(error.message === 'Status inválido.' ? 400 : 500).json({ error: error.message || 'Não foi possível registrar a encomenda.' });
  }
});

app.patch('/api/packages/:id', upload.single('photo'), async (req, res) => {
  try {
    const payload = packagePayload(req.body);
    const updates = [];
    const values = [];
    for (const [field, value] of Object.entries(payload)) {
      updates.push(`${field} = ?`);
      values.push(value || null);
    }
    if (req.file) {
      updates.push('photo_path = ?');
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
    values.push(req.params.id);
    const [result] = await pool.execute(`UPDATE packages SET ${updates.join(', ')} WHERE id = ?`, values);
    if (!result.affectedRows) {
      res.status(404).json({ error: 'Encomenda não encontrada.' });
      return;
    }
    const [rows] = await pool.execute('SELECT * FROM packages WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (error) {
    console.error('Could not update package:', error.message);
    res.status(error.message === 'Status inválido.' ? 400 : 500).json({ error: error.message || 'Não foi possível atualizar a encomenda.' });
  }
});

app.delete('/api/packages/:id', async (req, res) => {
  try {
    const [result] = await pool.execute('DELETE FROM packages WHERE id = ?', [req.params.id]);
    if (!result.affectedRows) {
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
    console.log(`Package Universe API listening on http://localhost:${port}`);
  });
}

export default app;
