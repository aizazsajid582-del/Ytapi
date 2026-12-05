const express = require('express');
const cors = require('cors');
const playdl = require('play-dl');

const app = express();
app.use(cors());

app.get('/download', async (req, res) => {
    let videoUrl = req.query.url;
    
    if (!videoUrl) {
        return res.status(400).json({ error: 'Please provide a YouTube URL' });
    }

    try {
        // YouTube URL se sirf Video ID nikalna
        let videoId = '';
        if (videoUrl.includes('v=')) {
            videoId = videoUrl.split('v=')[1].split('&')[0];
        } else if (videoUrl.includes('youtu.be/')) {
            videoId = videoUrl.split('youtu.be/')[1].split('?')[0];
        } else if (videoUrl.includes('/shorts/')) {
            videoId = videoUrl.split('/shorts/')[1].split('?')[0];
        } else {
            videoId = videoUrl; // Agar direct ID pass ho rahi ho
        }

        if (!videoId) throw new Error('Invalid YouTube URL Format');

        console.log('Downloading Video ID:', videoId);
        
        // play-dl ko clean URL dena
        const stream = await playdl.stream(`https://www.youtube.com/watch?v=${videoId}`, { quality: 2 });

        res.setHeader('Content-Type', 'audio/mp4');

        stream.stream.on('error', (err) => {
            console.error('Stream Error:', err.message);
            if (!res.headersSent) {
                res.status(500).json({ error: 'Stream failed', details: err.message });
            }
        });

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
