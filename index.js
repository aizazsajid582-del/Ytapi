
import express from 'express';
import { Innertube } from 'youtubei.js';
import { Readable } from 'node:stream';

const app = express();

const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.API_KEY || '';
const REQUEST_TIMEOUT = Number(
  process.env.REQUEST_TIMEOUT || 120000
);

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
      .then(client => {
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
    return res.status(401).json({
      error: 'Unauthorized'
    });
  }

  next();
}

// --------------------------------------------------
// FORMAT SELECTION
// --------------------------------------------------

function selectAudioFormat(info) {
  const formats = info.streaming_data?.adaptive_formats || [];

  // Prefer MP4/AAC.
  const mp4 = formats
    .filter(format =>
      format.mime_type?.startsWith('audio/mp4') &&
      format.mime_type.includes('mp4a')
    )
    .sort((a, b) =>
      (b.bitrate || 0) - (a.bitrate || 0)
    );

  if (mp4.length) {
    return mp4[0];
  }

  // Fallback to WebM/Opus.
  const webm = formats
    .filter(format =>
      format.mime_type?.startsWith('audio/webm') &&
      format.mime_type.includes('opus')
    )
    .sort((a, b) =>
      (b.bitrate || 0) - (a.bitrate || 0)
    );

  return webm[0] || null;
}

// --------------------------------------------------
// HEALTH CHECK
// --------------------------------------------------

app.get('/', (req, res) => {
  res.json({
    status: true,
    service: 'HACKER 47 POWER API',
    version: '1.1.0'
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
  let timedOut = false;

  const timeout = setTimeout(() => {
    timedOut = true;

    if (!res.headersSent) {
      res.status(504).json({
        error: 'Download timed out'
      });
    } else {
      res.destroy();
    }

    source?.destroy();
  }, REQUEST_TIMEOUT);

  timeout.unref();

  try {
    const client = await getInnertube();

    if (timedOut || res.destroyed) return;

    const info = await client.getBasicInfo(videoId);

    if (timedOut || res.destroyed) return;

    const format = selectAudioFormat(info);

    if (!format) {
      return res.status(415).json({
        error: 'No supported MP4/AAC or WebM/Opus audio format'
      });
    }

    const mimeType = format.mime_type.split(';')[0];

    const extension = mimeType === 'audio/mp4'
      ? 'm4a'
      : 'webm';

    const safeTitle = String(
      info.basic_info?.title || videoId
    )
      .replace(/[^\w\s.-]/g, '')
      .trim()
      .slice(0, 100) || videoId;

    const author = String(
      info.basic_info?.author || 'Unknown'
    ).slice(0, 100);

    // Download the selected format by its actual itag.
    const audioStream = await info.download({
      itag: format.itag
    });

    if (timedOut || res.destroyed) {
      audioStream.cancel?.();
      return;
    }

    source = Readable.fromWeb(audioStream);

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

    source.on('error', error => {
      console.error('Stream error:', error.message);

      if (!res.headersSent) {
        res.status(502).json({
          error: 'Audio stream failed'
        });
      } else {
        res.destroy(error);
      }
    });

    source.pipe(res);

  } catch (error) {
    console.error('Download error:', error.message);

    if (res.headersSent || res.destroyed) {
      return res.destroy();
    }

    const message = error.message || '';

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
      error: reason
    });

  } finally {
    clearTimeout(timeout);
  }
});

// --------------------------------------------------
// UNKNOWN ROUTES
// --------------------------------------------------

app.use((req, res) => {
  res.status(404).json({
    error: 'Endpoint not found'
  });
});

// --------------------------------------------------
// START SERVER
// --------------------------------------------------

app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `HACKER 47 POWER API running on port ${PORT}`
  );
});
