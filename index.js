import express from 'express';
import { Innertube } from 'youtubei.js';
import { Readable } from 'node:stream';

const app = express();

const PORT = Number(process.env.PORT || 8080);
const API_KEY = process.env.API_KEY || '';
const REQUEST_TIMEOUT = Number(process.env.REQUEST_TIMEOUT || 120000);

app.disable('x-powered-by');

let innertube;
let initializing;

// --------------------------------------------------
// INNERTUBE INITIALIZATION
// --------------------------------------------------

async function getInnertube() {
  if (innertube) return innertube;

  if (!initializing) {
    initializing = Innertube.create({
      lang: 'en',
      location: 'US',
      retrieve_player: true,
      enable_session_cache: true
    })
      .then((client) => {
        innertube = client;
        return client;
      })
      .finally(() => {
        initializing = undefined;
      });
  }

  return initializing;
}

// --------------------------------------------------
// AUTHENTICATION
// --------------------------------------------------

function authenticate(req, res, next) {
  if (!API_KEY) return next();

  if (req.get('x-api-key') !== API_KEY) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  next();
}

// --------------------------------------------------
// FORMAT SELECTION
// --------------------------------------------------

function selectAudioFormat(info) {
  const formats = info.streaming_data?.adaptive_formats || [];

  const mp4 = formats
    .filter((format) =>
      format.mime_type?.startsWith('audio/mp4') &&
      format.mime_type.includes('mp4a')
    )
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

  if (mp4.length) return mp4[0];

  const webm = formats
    .filter((format) =>
      format.mime_type?.startsWith('audio/webm') &&
      format.mime_type.includes('opus')
    )
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

  return webm[0] || null;
}

// --------------------------------------------------
// STREAM CONVERSION
// --------------------------------------------------

function toNodeReadable(stream) {
  if (stream instanceof Readable) {
    return stream;
  }

  if (stream && typeof stream.getReader === 'function') {
    return Readable.fromWeb(stream);
  }

  if (stream && typeof stream[Symbol.asyncIterator] === 'function') {
    return Readable.from(stream);
  }

  throw new Error('Unsupported audio stream type returned by youtubei.js');
}

// --------------------------------------------------
// HEALTH CHECK
// --------------------------------------------------

app.get('/', (req, res) => {
  res.json({
    status: true,
    service: 'HACKER 47 POWER API',
    version: '1.1.2'
  });
});

// --------------------------------------------------
// DOWNLOAD ENDPOINT
// GET /download?id=VIDEO_ID
// --------------------------------------------------

app.get('/download', authenticate, async (req, res) => {
  const videoId = String(req.query.id || '').trim();

  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return res.status(400).json({
      error: 'Invalid YouTube video ID'
    });
  }

  let source;
  let audioStream;
  let timedOut = false;
  let finished = false;

  const timeout = setTimeout(() => {
    timedOut = true;

    console.error(`[Download] Request timed out for ${videoId}`);

    if (!res.headersSent) {
      res.status(504).json({ error: 'Download timed out' });
    } else {
      res.destroy();
    }

    try {
      source?.destroy();
      audioStream?.cancel?.();
      audioStream?.destroy?.();
    } catch (error) {
      console.error('[Download] Timeout cleanup error:', error.message);
    }
  }, REQUEST_TIMEOUT);

  timeout.unref();

  res.on('close', () => {
    if (!finished) {
      try {
        source?.destroy();
        audioStream?.cancel?.();
        audioStream?.destroy?.();
      } catch {
        // Best-effort cleanup after client disconnect.
      }
    }
  });

  try {
    console.log(`[Download] Starting request for ${videoId}`);

    const client = await getInnertube();

    if (timedOut || res.destroyed) return;

    let info;

    // Try iOS client first. Its audio formats may contain direct URLs.
    try {
      console.log(`[Download] Getting video info with IOS client: ${videoId}`);
      info = await client.getBasicInfo(videoId, { client: 'IOS' });
    } catch (iosError) {
      console.error('[Download] IOS client failed:', iosError?.message);

      if (timedOut || res.destroyed) return;

      console.log(`[Download] Trying WEB client: ${videoId}`);
      info = await client.getBasicInfo(videoId, { client: 'WEB' });
    }

    if (timedOut || res.destroyed) return;

    const format = selectAudioFormat(info);

    if (!format) {
      return res.status(415).json({
        error: 'No supported MP4/AAC or WebM/Opus audio format'
      });
    }

    if (!format.itag) {
      throw new Error('Selected audio format has no itag');
    }

    const mimeType = String(format.mime_type || '')
      .split(';')[0]
      .trim()
      .toLowerCase();

    const extension = mimeType === 'audio/mp4' ? 'm4a' : 'webm';

    const safeTitle = String(info.basic_info?.title || videoId)
      .replace(/[^\w\s.-]/g, '')
      .trim()
      .slice(0, 100) || videoId;

    const author = String(info.basic_info?.author || 'Unknown')
      .slice(0, 100);

    console.log(
      `[Download] Selected format: itag=${format.itag}, mime=${mimeType}`
    );

    console.log(
      `[Download] Format has direct URL: ${Boolean(format.url)}`
    );

    audioStream = await info.download({ itag: format.itag });

    if (timedOut || res.destroyed) {
      try {
        audioStream?.cancel?.();
        audioStream?.destroy?.();
      } catch {
        // Best-effort cleanup.
      }
      return;
    }

    source = toNodeReadable(audioStream);

    res.status(200);
    res.setHeader('Content-Type', mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${videoId}.${extension}"`
    );
    res.setHeader('X-Audio-Extension', extension);
    res.setHeader('X-Audio-Title', encodeURIComponent(safeTitle));
    res.setHeader('X-Audio-Artist', encodeURIComponent(author));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    source.on('error', (error) => {
      console.error(`[Download] Stream error for ${videoId}:`, error);

      if (!res.headersSent) {
        res.status(502).json({ error: 'Audio stream failed' });
      } else {
        res.destroy(error);
      }
    });

    source.on('end', () => {
      finished = true;
      console.log(`[Download] Stream completed for ${videoId}`);
    });

    source.pipe(res);
  } catch (error) {
    console.error(`[Download] Full error for ${videoId}:`, error);
    console.error('[Download] Message:', error?.message);
    console.error('[Download] Stack:', error?.stack);
    console.error('[Download] Cause:', error?.cause);

    if (res.headersSent || res.destroyed) {
      return res.destroy();
    }

    const message = String(error?.message || '');
    let status = 502;
    let reason = 'Unable to retrieve audio';

    if (/bot|not a robot/i.test(message)) {
      reason = 'YouTube rejected the request as automated traffic';
    } else if (/private|unavailable|not available/i.test(message)) {
      status = 404;
      reason = 'Video unavailable or private';
    } else if (/age|sign in|login/i.test(message)) {
      status = 403;
      reason = 'Video requires authentication';
    } else if (/timeout|timed out/i.test(message)) {
      status = 504;
      reason = 'YouTube request timed out';
    }

    res.status(status).json({
      error: reason,
      detail: message || 'Unknown error'
    });
  } finally {
    clearTimeout(timeout);
  }
});

// --------------------------------------------------
// UNKNOWN ROUTES
// --------------------------------------------------

app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// --------------------------------------------------
// START SERVER
// --------------------------------------------------

app.listen(PORT, '0.0.0.0', () => {
  console.log(`HACKER 47 POWER API running on port ${PORT}`);
});
