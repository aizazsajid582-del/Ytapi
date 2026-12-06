import express from 'express';

const app = express();

const PORT = Number(process.env.PORT || 8080);
const API_KEY = process.env.API_KEY || '';
const REQUEST_TIMEOUT = Number(process.env.REQUEST_TIMEOUT || 30000);

app.disable('x-powered-by');

function authenticate(req, res, next) {
  if (!API_KEY) return next();

  if (req.get('x-api-key') !== API_KEY) {
    return res.status(401).json({
      status: false,
      error: 'Unauthorized'
    });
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
        'User-Agent': 'HACKER-47-Audio-API/1.0'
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
  if (Array.isArray(value)) {
    return value.map((item) => String(item || '').trim()).filter(Boolean).join(', ');
  }

  return String(value || '').trim();
}

function safeFilename(value) {
  return String(value || 'audio')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .trim()
    .slice(0, 120) || 'audio';
}

function getExtension(filename) {
  const name = String(filename || '').toLowerCase();
  const dotIndex = name.lastIndexOf('.');

  return dotIndex >= 0 ? name.slice(dotIndex + 1) : '';
}

function isAudioFile(file) {
  if (!file || typeof file !== 'object') return false;

  const name = String(file.name || '').toLowerCase();
  const format = String(file.format || '').toLowerCase();

  const audioExtensions = [
    'mp3',
    'm4a',
    'mp4',
    'ogg',
    'oga',
    'opus',
    'flac',
    'wav',
    'aac',
    'wma',
    'aiff',
    'aif'
  ];

  const audioFormats = [
    'mp3',
    'm4a',
    'mpeg audio',
    'ogg vorbis',
    'ogg audio',
    'opus',
    'flac',
    'wave',
    'wav',
    'aac',
    'windows media audio',
    'aiff',
    'audio'
  ];

  const extension = getExtension(name);

  return (
    audioExtensions.includes(extension) ||
    audioFormats.some((item) => format.includes(item))
  );
}

function getAudioPriority(file) {
  const priority = ['mp3', 'm4a', 'ogg', 'opus', 'flac', 'wav', 'aac', 'wma'];
  const extension = getExtension(file?.name);
  const index = priority.indexOf(extension);

  return index === -1 ? 999 : index;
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

    const docs = Array.isArray(data?.response?.docs)
      ? data.response.docs
      : [];

    return res.json({
      status: true,
      results: docs
        .filter((item) => item?.identifier)
        .map((item) => ({
          id: item.identifier,
          title: cleanText(item.title) || item.identifier,
          artist: cleanText(item.creator) || 'Unknown'
        }))
    });
  } catch (error) {
    console.error('[Search] Error:', error.message);

    return res.status(502).json({
      status: false,
      error: 'Audio search failed',
      detail: error.message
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

    // Preferred formats first; unknown formats go last.
    audioFiles.sort((a, b) => getAudioPriority(a) - getAudioPriority(b));

    const file = audioFiles[0];
    const encodedPath = String(file.name)
      .split('/')
      .map((part) => encodeURIComponent(part))
      .join('/');

    const downloadUrl =
      `https://archive.org/download/${encodeURIComponent(identifier)}/${encodedPath}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

    let upstream;

    try {
      upstream = await fetch(downloadUrl, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'HACKER-47-Audio-API/1.0 (audio download)'
        }
      });
    } finally {
      clearTimeout(timer);
    }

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

// Unknown endpoint
app.use((req, res) => {
  res.status(404).json({
    status: false,
    error: 'Endpoint not found'
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`HACKER 47 AUDIO API running on port ${PORT}`);
});
