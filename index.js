const express = require('express');
const cors = require('cors');
const ytdlModule = require('@distube/ytdl-core');
const ytdl = ytdlModule.default || ytdlModule;

const app = express();
app.use(cors());

app.get('/download', async (req, res) => {
    const videoUrl = req.query.url;
    
    if (!videoUrl) {
        return res.status(400).json({ error: 'Please provide a YouTube URL' });
    }

    try {
        if (!ytdl.validateURL(videoUrl)) {
            return res.status(400).json({ error: 'Invalid YouTube URL' });
        }

        console.log('Fetching info for:', videoUrl);
        
        // Pehle info fetch karenge taake error jaldi pakra jaye
        const info = await ytdl.getInfo(videoUrl);
        
        console.log('Starting download stream...');
        const stream = ytdl.downloadFromInfo(info, { 
            filter: 'audioonly', 
            quality: 'highestaudio',
            highWaterMark: 1 << 25
        });

        res.setHeader('Content-Type', 'audio/mp4');

        // ERROR HANDLING (Sabse ahem step)
        stream.on('error', (err) => {
            console.error('Stream Error:', err.message);
            if (!res.headersSent) {
                res.status(500).json({ error: 'Stream failed', details: err.message });
            }
        });

        stream.pipe(res);

    } catch (error) {
        console.error('API Error:', error.message);
        res.status(500).json({ error: 'Failed to download', details: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`API is running on port ${PORT}`);
});
