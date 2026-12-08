import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { handleApi } from './api.mjs';

export { createApi, handleApi } from './api.mjs';

const entryPath = fileURLToPath(import.meta.url);
if (process.argv[1] === entryPath) {
  try {
    process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const port = Number(process.env.BOOMBERG_API_PORT ?? '4174');
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('BOOMBERG_API_PORT must be an integer from 1 to 65535.');
  }
  const host = '127.0.0.1';
  createServer(async (req, res) => {
    try {
      if (await handleApi(req, res)) return;
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found.');
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Invalid request.');
    }
  }).listen(port, host, () => {
    console.log('BOOMberg API listening at http://' + host + ':' + port);
  });
}
