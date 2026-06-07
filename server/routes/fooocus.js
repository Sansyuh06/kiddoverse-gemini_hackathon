/**
 * Image Generation Routes - Direct local generation via Python subprocess.
 *
 * Uses SDXL + Lightning LoRA (4 steps) for fast local image generation.
 * No external Fooocus server needed - runs as a persistent child process.
 */
const express = require('express');
const router = express.Router();
const path = require('path');
const { spawn } = require('child_process');

// Configuration
const PYTHON_PATH = process.env.IMAGEGEN_PYTHON || path.join(__dirname, '..', 'imagegen_venv', 'Scripts', 'python.exe');
const SCRIPT_PATH = path.join(__dirname, '..', 'generate_image.py');
const GENERATED_DIR = path.join(__dirname, '..', 'generated_images');

const DEFAULT_WIDTH = 704;
const DEFAULT_HEIGHT = 1344;
const DEFAULT_STEPS = parseInt(process.env.IMAGEGEN_STEPS || '4', 10);
const DEFAULT_GUIDANCE = parseFloat(process.env.IMAGEGEN_GUIDANCE || '0');
const DEFAULT_TIMEOUT_MS = parseInt(process.env.IMAGEGEN_TIMEOUT_MS || '120000', 10);
const MAX_IMAGES = parseInt(process.env.IMAGEGEN_MAX_IMAGES || '4', 10);

const WONDER_NEGATIVE = 'nsfw, violent, scary, blood, weapon, gore, nude, adult, dark, horror, realistic photo, ugly, deformed';
const SANCTUARY_NEGATIVE = 'nsfw, violent, gore, nude, adult content, cartoon, childish, bright colors, happy faces, cute, anime, cheerful, comic style, deformed, ugly';

// Helpers
function parseDimensions(aspectRatio) {
  if (!aspectRatio || typeof aspectRatio !== 'string') {
    return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  }
  const normalized = aspectRatio.replace(/\u00d7/g, 'x');
  const match = normalized.match(/(\d+)\s*[xX]\s*(\d+)/);
  if (!match) {
    return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  }
  const width = parseInt(match[1], 10);
  const height = parseInt(match[2], 10);
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  }
  return { width, height };
}

function clampImageCount(value) {
  const count = parseInt(value, 10);
  if (!Number.isFinite(count) || count < 1) return 1;
  return Math.min(count, MAX_IMAGES);
}

// Persistent Python Subprocess Manager
let pythonProcess = null;
let isReady = false;
let requestQueue = [];
let currentResolve = null;
let currentReject = null;
let outputBuffer = '';

function rejectAll(err) {
  if (currentReject) {
    currentReject(err);
    currentResolve = null;
    currentReject = null;
  }
  while (requestQueue.length > 0) {
    const { reject } = requestQueue.shift();
    reject(err);
  }
}

function startImageGen() {
  if (pythonProcess) return;

  console.log('[ImageGen] Starting Python subprocess...');
  console.log(`[ImageGen] Python: ${PYTHON_PATH}`);
  console.log(`[ImageGen] Script: ${SCRIPT_PATH}`);

  pythonProcess = spawn(PYTHON_PATH, [SCRIPT_PATH], {
    stdio: ['pipe', 'pipe', 'pipe'],
    cwd: path.dirname(SCRIPT_PATH),
  });

  pythonProcess.stdout.on('data', (data) => {
    outputBuffer += data.toString();
    const lines = outputBuffer.split('\n');
    outputBuffer = lines.pop();

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (!isReady && trimmed.includes('READY')) {
        isReady = true;
        console.log('[ImageGen] Pipeline loaded and ready');
        processQueue();
        continue;
      }

      try {
        const result = JSON.parse(trimmed);
        if (currentResolve) {
          currentResolve(result);
        }
      } catch {
        console.log(`[ImageGen stdout] ${trimmed}`);
      }
    }
  });

  pythonProcess.stderr.on('data', (data) => {
    const text = data.toString().trim();
    if (text) console.log(`[ImageGen] ${text}`);
  });

  pythonProcess.on('close', (code) => {
    console.log(`[ImageGen] Process exited with code ${code}`);
    pythonProcess = null;
    isReady = false;
    outputBuffer = '';
    rejectAll(new Error('ImageGen process died'));

    console.log('[ImageGen] Will restart in 3s...');
    setTimeout(startImageGen, 3000);
  });

  pythonProcess.on('error', (err) => {
    console.error(`[ImageGen] Failed to start: ${err.message}`);
    pythonProcess = null;
    isReady = false;
    rejectAll(err);
  });
}

function processQueue() {
  if (!isReady || currentResolve || requestQueue.length === 0) return;

  const { request, resolve, reject } = requestQueue.shift();
  currentResolve = resolve;
  currentReject = reject;

  try {
    const jsonLine = JSON.stringify(request) + '\n';
    pythonProcess.stdin.write(jsonLine);
  } catch (err) {
    reject(err);
    currentResolve = null;
    currentReject = null;
    processQueue();
  }
}

function generateImage(options) {
  const {
    prompt,
    negativePrompt,
    width = DEFAULT_WIDTH,
    height = DEFAULT_HEIGHT,
    steps = DEFAULT_STEPS,
    guidanceScale = DEFAULT_GUIDANCE,
    seed = -1,
    numImages = 1,
  } = options || {};

  return new Promise((resolve, reject) => {
    let timeout = null;

    const wrappedResolve = (result) => {
      if (timeout) clearTimeout(timeout);
      if (currentResolve === wrappedResolve) {
        currentResolve = null;
        currentReject = null;
      }
      resolve(result);
      processQueue();
    };

    const wrappedReject = (err) => {
      if (timeout) clearTimeout(timeout);
      if (currentReject === wrappedReject) {
        currentResolve = null;
        currentReject = null;
      }
      reject(err);
      processQueue();
    };

    timeout = setTimeout(() => {
      wrappedReject(new Error('Image generation timed out'));
    }, DEFAULT_TIMEOUT_MS);

    requestQueue.push({
      request: {
        prompt,
        negative_prompt: negativePrompt,
        width,
        height,
        steps,
        guidance_scale: guidanceScale,
        seed,
        num_images: numImages,
      },
      resolve: wrappedResolve,
      reject: wrappedReject,
    });

    if (!pythonProcess) {
      startImageGen();
    } else {
      processQueue();
    }
  });
}

// Start on module load
startImageGen();

// Serve generated images
const fs = require('fs');
if (!fs.existsSync(GENERATED_DIR)) fs.mkdirSync(GENERATED_DIR, { recursive: true });
router.use('/images', express.static(GENERATED_DIR));

// Helper: Convert result to image URLs
function resultToImageUrls(result) {
  if (result && result.success) {
    const paths = Array.isArray(result.paths)
      ? result.paths
      : result.path
        ? [result.path]
        : [];
    return paths.map((p) => {
      const filename = path.basename(p);
      return `http://localhost:${process.env.SERVER_PORT || 3001}/api/fooocus/images/${filename}`;
    });
  }
  return [];
}

// Wonder mode
router.post('/wonder', async (req, res) => {
  try {
    const { imagePrompt } = req.body;
    if (!imagePrompt || typeof imagePrompt !== 'string') {
      return res.json({ success: false, images: [], error: 'Missing imagePrompt' });
    }
    const safePrompt = `children's storybook illustration, bright warm colors, friendly characters, ${imagePrompt}`;

    const result = await generateImage({
      prompt: safePrompt,
      negativePrompt: WONDER_NEGATIVE,
      width: DEFAULT_WIDTH,
      height: DEFAULT_HEIGHT,
    });
    res.json({ success: true, images: resultToImageUrls(result) });
  } catch (error) {
    console.error('[ImageGen Wonder Error]', error.message);
    res.json({ success: false, images: [], error: error.message });
  }
});

// Sanctuary mode
router.post('/sanctuary', async (req, res) => {
  try {
    const { imagePrompt } = req.body;
    if (!imagePrompt || typeof imagePrompt !== 'string') {
      return res.json({ success: false, images: [], error: 'Missing imagePrompt' });
    }
    const safePrompt = `${imagePrompt}, muted desaturated palette with one warm accent color, atmospheric, impressionist, never pure black use deep midnight blue or charcoal grey, protagonist has warm light around them`;

    const result = await generateImage({
      prompt: safePrompt,
      negativePrompt: SANCTUARY_NEGATIVE,
      width: DEFAULT_WIDTH,
      height: DEFAULT_HEIGHT,
    });
    res.json({ success: true, images: resultToImageUrls(result) });
  } catch (error) {
    console.error('[ImageGen Sanctuary Error]', error.message);
    res.json({ success: false, images: [], error: error.message });
  }
});

// AI Art Studio (generic)
router.post('/generate', async (req, res) => {
  try {
    const { imagePrompt, negativePrompt, aspectRatio, imageNumber, seed, steps, guidanceScale } = req.body || {};
    if (!imagePrompt || typeof imagePrompt !== 'string') {
      return res.json({ success: false, images: [], error: 'Missing imagePrompt' });
    }
    const { width, height } = parseDimensions(aspectRatio);
    const numImages = clampImageCount(imageNumber);

    const result = await generateImage({
      prompt: imagePrompt,
      negativePrompt: negativePrompt || WONDER_NEGATIVE,
      width,
      height,
      steps: Number.isFinite(Number(steps)) ? Number(steps) : DEFAULT_STEPS,
      guidanceScale: Number.isFinite(Number(guidanceScale)) ? Number(guidanceScale) : DEFAULT_GUIDANCE,
      seed: Number.isFinite(Number(seed)) ? Number(seed) : -1,
      numImages,
    });
    res.json({ success: true, images: resultToImageUrls(result) });
  } catch (error) {
    console.error('[ImageGen Generate Error]', error.message);
    res.json({ success: false, images: [], error: error.message });
  }
});

// Health check
router.get('/health', async (req, res) => {
  res.json({ online: isReady, type: 'direct-local', gpu: true });
});

module.exports = router;
