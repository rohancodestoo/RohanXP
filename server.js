import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use('/assets', express.static(path.join(__dirname, 'assets'), { dotfiles: 'ignore' }));

const publicFiles = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/style.css', 'style.css'],
  ['/script.js', 'script.js'],
  ['/xp-enhancements.css', 'xp-enhancements.css'],
  ['/xp-enhancements.js', 'xp-enhancements.js'],
  ['/test.html', 'test.html'],
]);

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const file = publicFiles.get(req.path);
  if (file) return res.sendFile(path.join(__dirname, file));
  return next();
});

app.use((req, res) => {
  if (req.method === 'GET' && !path.extname(req.path)) {
    return res.sendFile(path.join(__dirname, 'index.html'));
  }
  return res.status(404).send('Not Found');
});

app.listen(PORT, HOST, () => {
  console.log(`RohanXP server listening on http://${HOST}:${PORT}`);
});
