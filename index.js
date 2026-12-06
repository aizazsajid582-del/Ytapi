import express from 'express';

const app = express();

const PORT = Number(process.env.PORT || 8080);
const API_KEY = process.env.API_KEY || '';
const REQUEST_TIMEOUT = Number(process.env.REQUEST_TIMEOUT || 30000);

app.disable('x-powered-by');

function authenticate(req, res, next) {
  if (!API_KEY) return next();

  if (req.get('x-api-key') !== API_KEY) {
    return res.status(401).json({ status: false, error: 'Unauthorized' });
  }

  next();
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'HACKER-47-Audio-API/1.0 (audio search)'
      }
    });

    if (!response.ok) {
      throw new Error(`Archive.org returned HTTP ${response.status}`);
    }

    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function cleanText(value) {
  if (Array.isArray(value)) return value.join(', ');
  return String(value || '').trim();
}

function safeFilename(value) {
  return String(value || 'audio')
    .replace(/[<>:"/\\\\|?*\\x00-\\x1F]/g, '')
    .trim()
    .slice(0, 120) || 'audio';
}

function isAudioFile(file) {
  const name = String(file?.name || '').toLowerCase();
  const format = String(file?.format || '').toLowerCase();

  return (
    /\\.(mp3|m4a|ogg|opus|flac|wav|aac|wma)$/i.test(name) ||
    /^(mp3|m4a|ogg|opus|flac|wav|aac|windows media audio)$/i.test(format)
  );
}

// Health check
app.get('/', (req, res) => {
  res.json({
    status: true,
    service: 'HACKER 47 AUDIO API',
    version: '1.0.0',
    source: 'Internet Archive'
  });
});

// Search audio
// GET /search?q=search words
app.get('/search', authenticate, async (req, res) => {
  const query = String(req.query.q || '').trim();

  if (query.length < 2) {
    return res.status(400).json({
      status: false,
      error: 'Search query must be at least 2 characters'
    });
  }

  try {
    const params = new URLSearchParams({
      q: `(${query}) AND mediatype:audio`,
      fl: 'identifier,title,creator',
      rows: '10',
      page: '1',
      output: 'json'
    });

    const data = await fetchJson(
      `https://archive.org/advancedsearch.php?${params.toString()}`
    );

    const docs = data?.response?.docs || [];

    return res.json({
      status: true,
      results: docs.map((item) => ({
        id: item.identifier,
        title: cleanText(item.title),
        artist: cleanText(item.creator) || 'Unknown'
      }))
    });
  } catch (error) {
    console.error('[Search] Error:', error.message);

    return res.status(502).json({
      status: false,
      error: 'Audio search failed'
    });
  }
});

// Download/stream an audio item
// GET /download?id=ARCHIVE_IDENTIFIER
app.get('/download', authenticate, async (req, res) => {
  const identifier = String(req.query.id || '').trim();

  if (!/^[a-zA-Z0-9._-]{1,200}$/.test(identifier)) {
    return res.status(400).json({
      status: false,
      error: 'Invalid Archive identifier'
    });
  }

  try {
    const metadata = await fetchJson(
      `https://archive.org/metadata/${encodeURIComponent(identifier)}`
    );

    const files = Array.isArray(metadata?.files) ? metadata.files : [];
    const audioFiles = files.filter(isAudioFile);

    if (!audioFiles.length) {
      return res.status(404).json({
        status: false,
        error: 'No downloadable audio file found for this item'
      });
    }

    // Prefer MP3, then M4A, then other supported audio formats.
    const priority = ['mp3', 'm4a', 'ogg', 'opus', 'flac', 'wav', 'aac', 'wma'];

    audioFiles.sort((a, b) => {
      const extA = String(a.name).split('.').pop().toLowerCase();
      const extB = String(b.name).split('.').pop().toLowerCase();
      return priority.indexOf(extA) - priority.indexOf(extB);
    });

    const file = audioFiles[0];
    const encodedPath = file.name
      .split('/')
      .map((part) => encodeURIComponent(part))
      .join('/');

    const downloadUrl =
      `https://archive.org/download/${encodeURIComponent(identifier)}/${encodedPath}`;

    const upstream = await fetch(downloadUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'HACKER-47-Audio-API/1.0 (audio download)'
      }
    });

    if (!upstream.ok || !upstream.body) {
      throw new Error(`Archive audio download returned HTTP ${upstream.status}`);
    }

    const contentType =
      upstream.headers.get('content-type') || 'application/octet-stream';

    const title = cleanText(metadata?.metadata?.title) || identifier;
    const artist = cleanText(metadata?.metadata?.creator) || 'Unknown';

    res.status(200);
    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeFilename(file.name)}"`
    );
    res.setHeader('X-Audio-Title', encodeURIComponent(title));
    res.setHeader('X-Audio-Artist', encodeURIComponent(artist));
    res.setHeader('Cache-Control', 'no-store');

    // Forward the upstream stream without buffering the whole file.
    const { Readable } = await import('node:stream');
    Readable.fromWeb(upstream.body).pipe(res);
  } catch (error) {
    console.error('[Download] Error:', error.message);

    if (!res.headersSent) {
      res.status(502).json({
        status: false,
        error: 'Audio download failed',
        detail: error.message
      });
    } else {
      res.destroy();
    }
  }
});

app.use((req, res) => {
  res.status(404).json({
    status: false,
    error: 'Endpoint not found'
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`HACKER 47 AUDIO API running on port ${PORT}`);
});
