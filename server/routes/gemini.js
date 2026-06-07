/**
 * Story Generation Routes — 100% OFFLINE via local Ollama
 * Mounted at /api/gemini/* to preserve frontend compatibility.
 * NO external APIs — all generation runs on local hardware.
 */
const router = require('express').Router();
const { buildWonderSystemPrompt, buildWonderUserPrompt } = require('../utils/promptBuilder');
const { buildSanctuarySystemPrompt, buildSanctuaryUserPrompt, buildReflectionPrompt } = require('../utils/sanctuaryPrompt');
const { screenOutput } = require('../utils/safetyScreen');

const OLLAMA_URL = process.env.OLLAMA_API_URL || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3';

/**
 * Call local Ollama for JSON generation
 */
async function generateFromOllama(systemPrompt, userPrompt, temperature = 0.7) {
  const response = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      format: 'json',
      stream: false,
      options: { temperature, num_predict: 1024 }
    })
  });

  if (!response.ok) throw new Error(`Ollama error: ${response.status}`);
  const data = await response.json();
  return JSON.parse(data.message.content.replace(/```json\n?|\n?```/g, '').trim());
}

// ========== WONDER MODE (Luna) ==========
router.post('/wonder', async (req, res) => {
  try {
    const { userMessage, childProfile, turnNumber, previousNarration } = req.body;

    const systemPrompt = buildWonderSystemPrompt(childProfile) +
      "\n\nCRITICAL: You MUST ONLY return a valid, parsable JSON object. Do not include any markdown fences or conversational text outside the JSON.";
    const userPrompt = buildWonderUserPrompt(userMessage, turnNumber, previousNarration);

    const parsed = await generateFromOllama(systemPrompt, userPrompt, 0.7);

    // Ensure required fields exist
    if (!parsed.narration) parsed.narration = "Let me think of something wonderful...";
    if (!parsed.lunaDialogue) parsed.lunaDialogue = "Wow, let's see what happens next!";
    if (!parsed.imagePrompt) parsed.imagePrompt = 'beautiful magical scenery';
    if (!parsed.emotionalTone) parsed.emotionalTone = 'joyful';

    res.json({ success: true, data: parsed, provider: 'ollama_local' });
  } catch (error) {
    console.error('[Ollama Wonder Error]', error.message);
    res.status(500).json({
      success: false,
      error: 'Story generation failed. Is Ollama running? (ollama serve)',
      details: error.message
    });
  }
});

// ========== SANCTUARY MODE (Sage) ==========
router.post('/sanctuary', async (req, res) => {
  try {
    const { userMessage, profile, turnNumber, moodLevel, previousNarration } = req.body;

    const systemPrompt = buildSanctuarySystemPrompt(profile) +
      "\n\nCRITICAL: You MUST ONLY return a valid, parsable JSON object. Do not include any markdown fences or conversational text outside the JSON.";
    const userPrompt = buildSanctuaryUserPrompt(userMessage, turnNumber, moodLevel, previousNarration);

    const parsed = await generateFromOllama(systemPrompt, userPrompt, 0.6);

    // Screen Sage's output for safe messaging
    if (parsed.sageDialogue) {
      const screened = await screenOutput(parsed.sageDialogue);
      if (!screened.safe) {
        parsed.sageDialogue = screened.text;
        parsed._safetyOverride = true;
      }
    }

    if (parsed.safetyFlag) {
      return res.json({ safetyFlag: true, safetyResponse: parsed.safetyResponse, type: 'crisis' });
    }

    res.json({ success: true, data: parsed, provider: 'ollama_local' });
  } catch (error) {
    console.error('[Ollama Sanctuary Error]', error.message);
    res.status(500).json({ success: false, error: 'Sage needs a moment. Is Ollama running?' });
  }
});

// ========== REFLECTION GENERATION ==========
router.post('/reflection', async (req, res) => {
  try {
    const { sessionSummary } = req.body;
    const prompt = buildReflectionPrompt(sessionSummary) +
      "\n\nCRITICAL: Return ONLY the reflection text, nothing else.";

    const response = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages: [
          { role: 'system', content: 'You are Sage, a reflective guide.' },
          { role: 'user', content: prompt }
        ],
        stream: false
      })
    });

    const data = await response.json();
    res.json({ success: true, reflection: data.message.content.trim(), provider: 'ollama_local' });
  } catch (error) {
    console.error('[Ollama Reflection Error]', error.message);
    res.status(500).json({ success: false, error: 'Could not generate reflection.' });
  }
});

module.exports = router;
