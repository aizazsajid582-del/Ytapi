const express = require('express');
const cors = require('cors');
const ytdlModule = require('@distube/ytdl-core');
const ytdl = ytdlModule.default || ytdlModule;

const app = express();
app.use(cors());

// API Endpoint
app.get('/download', async (req, res) => {
    const videoUrl = req.query.url;
    
    if (!videoUrl) {
        return res.status(400).json({ error: 'Please provide a YouTube URL' });
    }

    try {
        if (!ytdl.validateURL(videoUrl)) {
            return res.status(400).json({ error: 'Invalid YouTube URL' });
        }

        // Audio Stream start karna
        const stream = ytdl(videoUrl, { 
            filter: 'audioonly', 
            quality: 'highestaudio',
            highWaterMark: 1 << 25
        });

        res.setHeader('Content-Type', 'audio/mpeg');
        stream.pipe(res);

    } catch (error) {
        console.error('API Error:', error.message);
        res.status(500).json({ error: 'Failed to download audio', details: error.message });
    }
});

// Server Start
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`API is running on port ${PORT}`);
});
