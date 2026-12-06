import express from 'express';
import ytDlp from 'youtube-dl-exec';

const app = express();
const PORT = process.env.PORT || 3000;

app.get('/download', async (req, res) => {
    const videoId = req.query.id;
    if (!videoId) return res.status(400).json({ error: 'Video ID is required' });

    try {
        const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
        
        // yt-dlp engine use kar rahe hain (Sabse taqatwar engine)
        const stream = ytDlp.exec(videoUrl, {
            format: 'bestaudio[ext=m4a]/bestaudio',
            output: '-', // Stream to stdout
            quiet: true,
            noWarnings: true
        });

        res.header('Content-Type', 'audio/mp4');
        res.header('Content-Disposition', `attachment; filename="${videoId}.m4a"`);
        
        stream.stdout.pipe(res);

        // Error handling
        stream.on('error', (err) => {
            console.error('yt-dlp Error:', err.message);
            if (!res.headersSent) res.status(500).json({ error: 'Download failed' });
        });

    } catch (error) {
        console.error('API Error:', error.message);
        res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, () => console.log(`✅ My Custom API running on port ${PORT}`));
