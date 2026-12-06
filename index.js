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
            enable_session_cache: true,
            client_type: 'ANDROID' // YEH LINE YOUTUBE KO BLOCK KARNE SE ROKEGI
        });
    }
    return ytClient;
}

app.get('/download', async (req, res) => {
    const videoId = req.query.id;
    if (!videoId) return res.status(400).json({ error: 'Video ID required' });

    try {
        const yt = await getClient();
        
        console.log(`Fetching audio for: ${videoId}`);
        const stream = await yt.download(videoId, {
            type: 'audio',
            quality: 'best',
            format: 'mp4'
        });

        res.header('Content-Type', 'audio/mp4');
        res.header('Content-Disposition', `attachment; filename="${videoId}.m4a"`);
        
        const nodeStream = Readable.fromWeb(stream);
        nodeStream.pipe(res);

    } catch (error) {
        // Asal error ko console mein print karega taake pata chale
        console.error('Download Error Details:', error);
        res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, () => console.log(`HACKER 47 POWER API running on port ${PORT}`));
