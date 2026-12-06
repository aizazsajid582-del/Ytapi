import express from 'express';
import { Innertube } from 'youtubei.js';
import { Readable } from 'node:stream';

const app = express();
const PORT = process.env.PORT || 3000;

let ytClient = null;

async function getClient() {
    if (!ytClient) {
        ytClient = await Innertube.create({
            lang: 'en',
            location: 'US',
            retrieve_player: true,
            enable_session_cache: true
        });
    }
    return ytClient;
}

app.get('/download', async (req, res) => {
    const videoId = req.query.id;
    if (!videoId) return res.status(400).json({ error: 'Video ID required' });

    try {
        const yt = await getClient();
        
        // Naya aur simple tareeqa direct download karne ka
        const stream = await yt.download(videoId, {
            type: 'audio',
            quality: 'best',
            format: 'mp4' // Force mp4 (m4a) format for WhatsApp
        });

        res.header('Content-Type', 'audio/mp4');
        res.header('Content-Disposition', `attachment; filename="${videoId}.m4a"`);
        
        // Stream ko Node.js format mein convert karke send karna
        const nodeStream = Readable.fromWeb(stream);
        nodeStream.pipe(res);

    } catch (error) {
        console.error('Download Error:', error.message);
        res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, () => console.log(`HACKER 47 POWER API running on port ${PORT}`));
