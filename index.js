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
            client_type: 'IOS' // YEH LINE ERROR FIX KAREGI
        });
    }
    return ytClient;
}

app.get('/download', async (req, res) => {
    const videoId = req.query.id;
    if (!videoId) return res.status(400).json({ error: 'Video ID required' });

    try {
        const yt = await getClient();
        
        console.log(`Fetching Info for ID: ${videoId}`);
        // Pehle video ki info fetch karenge
        const info = await yt.getInfo(videoId);
        
        // Sirf Audio format select karenge
        const format = info.chooseFormat({ type: 'audio', quality: 'best' });
        if (!format) throw new Error('No audio format found');

        console.log(`Starting download...`);
        const stream = await info.download({ format });

        res.header('Content-Type', format.mime_type || 'audio/mp4');
        res.header('Content-Disposition', `attachment; filename="${videoId}.m4a"`);
        
        const nodeStream = Readable.fromWeb(stream);
        nodeStream.pipe(res);

    } catch (error) {
        console.error('Download Error:', error.message);
        res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, () => console.log(`HACKER 47 POWER API running on port ${PORT}`));
