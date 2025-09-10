import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import pkg from 'pg'
const { Pool } = pkg

const app = express()
app.use(express.json({ limit: '1mb' }))
app.use(cors({ origin: ['http://localhost:5173'], credentials: false }))

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false
})

async function ensureTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      id SERIAL PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      query_text TEXT NOT NULL,
      result_json JSONB NOT NULL
    )
  `)
  console.log('Table ensured (sessions)')
}
ensureTable().catch(err => {
  console.error('Table init error:', err)
  process.exit(1)
})

app.get('/api/health', (_req, res) => res.json({ ok: true }))

app.get('/api/sessions', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '50', 10), 200)
  try {
    const { rows } = await pool.query(
      'SELECT id, created_at, query_text, result_json FROM sessions ORDER BY created_at DESC LIMIT $1',
      [limit]
    )
    res.json(rows)
  } catch (e) {
    console.error('GET /sessions error', e)
    res.status(500).json({ error: 'failed_to_list' })
  }
})

app.post('/api/sessions', async (req, res) => {
  const { query_text, result_json } = req.body || {}
  if (!query_text || !result_json) {
    return res.status(400).json({ error: 'query_text and result_json required' })
  }
  try {
    const { rows } = await pool.query(
      'INSERT INTO sessions (query_text, result_json) VALUES ($1, $2) RETURNING id, created_at',
      [query_text, result_json]
    )
    res.status(201).json(rows[0])
  } catch (e) {
    console.error('POST /sessions error', e)
    res.status(500).json({ error: 'failed_to_insert' })
  }
})

const port = process.env.PORT || 4000
app.listen(port, () => console.log(`API running on http://localhost:${port}`))

