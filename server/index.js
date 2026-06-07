const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.SERVER_PORT || 3001;

// Middleware
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const corsOptions = {
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`CORS blocked: ${origin}`));
  },
  credentials: true,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '10mb' }));

// Safety screening middleware - runs on ALL Sanctuary routes
const { screenInput } = require('./utils/safetyScreen');
app.use('/api/sanctuary', async (req, res, next) => {
  if (req.body?.userMessage) {
    const safetyResult = await screenInput(req.body.userMessage, req.body?.userId);
    if (safetyResult.crisis) {
      return res.json({
        safetyFlag: true,
        safetyResponse: safetyResult.crisisResponse,
        type: 'crisis',
      });
    }
    req.safetyResult = safetyResult;
  }
  next();
});

// Setup routes
app.use('/api/gemini', require('./routes/gemini'));
app.use('/api/fooocus', require('./routes/fooocus'));
app.use('/api/tts', require('./routes/tts'));
app.use('/api/safety', require('./routes/safety'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'StoryWeaver Orchestration', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`🧶 StoryWeaver server running on http://localhost:${PORT}`);
  console.log(`   Story Engine: Ollama (llama3) — 100% offline`);
  console.log(`   Image Gen:    SDXL Lightning subprocess`);
  console.log(`   Voice Gen:    VITA TTS (port 8002)`);
});
