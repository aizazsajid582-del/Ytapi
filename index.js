const express = require('express');
const cors = require('cors');
const playdl = require('play-dl');

const app = express();
app.use(cors());

app.get('/download', async (req, res) => {
    const videoUrl = req.query.url;
    
    if (!videoUrl) {
        return res.status(400).json({ error: 'Please provide a YouTube URL' });
    }

    try {
        // Link valid hai ya nahi check karna
        if (!playdl.yt_validate(videoUrl)) {
            return res.status(400).json({ error: 'Invalid YouTube URL' });
        }

        console.log('Fetching stream for:', videoUrl);
        
        // Audio stream fetch karna
        const stream = await playdl.stream(videoUrl, { quality: 2 }); // 2 means highest audio

        // Content-Type set karna taake WhatsApp samajh sake
        res.setHeader('Content-Type', 'audio/mp4');

        // Error handling for stream
        stream.stream.on('error', (err) => {
            console.error('Stream Error:', err.message);
            if (!res.headersSent) {
                res.status(500).json({ error: 'Stream failed', details: err.message });
            }
        });

        // Stream ko response mein bhejna
        stream.stream.pipe(res);

    } catch (error) {
        console.error('API Error:', error.message);
        res.status(500).json({ error: 'Failed to download', details: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`API is running on port ${PORT}`);
});
