import express from 'express';
import { Innertube } from 'youtubei.js';
import { Readable } from 'node:stream';

const app = express();
const PORT = process.env.PORT || 3000;

// API ko fast rakhne ke liye client ko cache karenge
let ytClient = null;

async function getClient() {
    if (!ytClient) {
        ytClient = await Innertube.create({
            lang: 'en',
            location: 'US',
            retrieve_player: true,
            enable_session_cache: true,
            client_type: 'ANDROID' // Yeh line YouTube ka block bypass karti hai
        });
    }
    return ytClient;
}

app.get('/download', async (req, res) => {
    const videoId = req.query.id;
    if (!videoId) return res.status(400).json({ error: 'Video ID required' });

    try {
        const yt = await getClient();
        const info = await yt.getInfo(videoId);
        
        // Best Audio format select karna
        const format = info.chooseFormat({ type: 'audio', quality: 'best' });
        if (!format) throw new Error('No audio format found');

        const stream = await info.download({ format });

        res.header('Content-Type', format.mime_type);
        res.header('Content-Disposition', `attachment; filename="${videoId}.m4a"`);
        
        // WebStream ko Node Stream mein convert karke bhejna
        const nodeStream = Readable.fromWeb(stream);
        nodeStream.pipe(res);

    } catch (error) {
        console.error('Download Error:', error.message);
        res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, () => console.log(`HACKER 47 POWER API V2 running on port ${PORT}`));
