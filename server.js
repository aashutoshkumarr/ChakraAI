import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, statusCode, data) {
  const payload = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('Request payload too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

async function handleApiChat(req, res) {
  try {
    const body = await readJsonBody(req);
    const { provider, model, messages, systemPrompt } = body;

    if (!Array.isArray(messages) || messages.length === 0) {
      sendJson(res, 400, { error: 'messages array is required' });
      return;
    }

    if (provider === 'gemini') {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        sendJson(res, 400, { error: 'Server GEMINI_API_KEY is not configured' });
        return;
      }
      const targetModel = model || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const contents = messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '') }],
      }));
      const upstream = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
          contents,
          generationConfig: { temperature: 0.7, maxOutputTokens: 512 },
        }),
      });
      const data = await upstream.json();
      if (!upstream.ok) {
        sendJson(res, upstream.status, { error: data?.error?.message || 'Gemini API error' });
        return;
      }
      const reply = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
      sendJson(res, 200, { reply });
      return;
    }

    if (provider === 'openai') {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        sendJson(res, 400, { error: 'Server OPENAI_API_KEY is not configured' });
        return;
      }
      const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
      const targetModel = model || 'gpt-4o-mini';
      const fullMessages = systemPrompt
        ? [{ role: 'system', content: systemPrompt }, ...messages]
        : messages;
      const upstream = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: targetModel,
          messages: fullMessages,
          temperature: 0.7,
          max_tokens: 512,
        }),
      });
      const data = await upstream.json();
      if (!upstream.ok) {
        sendJson(res, upstream.status, { error: data?.error?.message || 'OpenAI API error' });
        return;
      }
      const reply = data?.choices?.[0]?.message?.content || '';
      sendJson(res, 200, { reply });
      return;
    }

    sendJson(res, 400, { error: 'Unsupported server chat provider' });
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
}

async function handleApiTranscribe(req, res) {
  try {
    const body = await readJsonBody(req, 8 * 1024 * 1024);
    const { audioBase64, mimeType = 'audio/wav', lang = 'en', provider, apiKey: clientKey, baseUrl: clientBaseUrl } = body;

    if (!audioBase64 || typeof audioBase64 !== 'string') {
      sendJson(res, 400, { error: 'audioBase64 is required' });
      return;
    }

    const openaiKey = (provider === 'openai' && clientKey) || process.env.OPENAI_API_KEY;
    const geminiKey = (provider === 'gemini' && clientKey) || process.env.GEMINI_API_KEY;

    if (openaiKey && provider !== 'gemini') {
      const baseUrl = (clientBaseUrl || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
      const audioBuffer = Buffer.from(audioBase64, 'base64');
      const form = new FormData();
      form.append('file', new Blob([audioBuffer], { type: mimeType }), 'speech.wav');
      form.append('model', 'whisper-1');
      if (lang) {
        form.append('language', String(lang).split('-')[0]);
      }

      const upstream = await fetch(`${baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${openaiKey}` },
        body: form,
      });
      const data = await upstream.json();
      if (!upstream.ok) {
        sendJson(res, upstream.status, { error: data?.error?.message || 'Transcription failed' });
        return;
      }
      sendJson(res, 200, { text: String(data?.text || '').trim(), providerUsed: 'openai-whisper' });
      return;
    }

    if (geminiKey) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const upstream = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: 'Transcribe the spoken speech in this audio verbatim. Return only the spoken words with normal punctuation, or an empty string if silent.',
                },
                {
                  inlineData: {
                    mimeType,
                    data: audioBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: { temperature: 0 },
        }),
      });
      const data = await upstream.json();
      if (!upstream.ok) {
        sendJson(res, upstream.status, { error: data?.error?.message || 'Gemini transcription failed' });
        return;
      }
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim() || '';
      sendJson(res, 200, { text, providerUsed: 'gemini-audio' });
      return;
    }

    sendJson(res, 400, { error: 'No server or client API key available for audio transcription' });
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Transcription error' });
  }
}

async function handleApiTts(req, res) {
  try {
    const body = await readJsonBody(req);
    const { text, voice = 'alloy', speed = 1.0, apiKey: clientKey, baseUrl: clientBaseUrl } = body;
    if (!text || !String(text).trim()) {
      sendJson(res, 400, { error: 'text is required' });
      return;
    }

    const openaiKey = clientKey || process.env.OPENAI_API_KEY;
    if (!openaiKey) {
      sendJson(res, 400, { error: 'No OpenAI API key configured for TTS' });
      return;
    }

    const baseUrl = (clientBaseUrl || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    const upstream = await fetch(`${baseUrl}/audio/speech`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model: 'tts-1',
        voice,
        input: String(text).slice(0, 1500),
        speed: Math.min(2.0, Math.max(0.5, Number(speed) || 1.0)),
        response_format: 'mp3',
      }),
    });

    if (!upstream.ok) {
      const errData = await upstream.json().catch(() => ({}));
      sendJson(res, upstream.status, { error: errData?.error?.message || 'TTS request failed' });
      return;
    }

    const audioArrayBuf = await upstream.arrayBuffer();
    const audioBuf = Buffer.from(audioArrayBuf);
    res.writeHead(200, {
      'Content-Type': 'audio/mpeg',
      'Content-Length': audioBuf.length,
      'Cache-Control': 'no-store',
    });
    res.end(audioBuf);
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'TTS error' });
  }
}

async function serveStatic(req, res, urlPath) {
  let cleanPath = decodeURIComponent(urlPath.split('?')[0]);
  if (cleanPath === '/') {
    cleanPath = '/index.html';
  }

  const resolvedPath = path.resolve(PUBLIC_DIR, `.${cleanPath}`);
  if (!resolvedPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(resolvedPath);
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(resolvedPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = await fs.readFile(resolvedPath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length,
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

export function createAppServer() {
  return http.createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && urlPath === '/api/health') {
      sendJson(res, 200, {
        ok: true,
        serverKeys: {
          gemini: Boolean(process.env.GEMINI_API_KEY),
          openai: Boolean(process.env.OPENAI_API_KEY),
        },
      });
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/chat') {
      await handleApiChat(req, res);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/transcribe') {
      await handleApiTranscribe(req, res);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/tts') {
      await handleApiTts(req, res);
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      await serveStatic(req, res, req.url || '/');
      return;
    }

    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const server = createAppServer();
  server.listen(port, host, () => {
    console.log(`Chakra Voice Chat running at http://${host}:${port}`);
  });
}
