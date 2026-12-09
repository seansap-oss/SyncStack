import { buildApp } from './app.js';
import { loadConfig } from './config.js';

async function main() {
  const config = loadConfig();
  const { app } = await buildApp({ config });

  try {
    await app.listen({ port: config.port, host: config.host });
    app.log.info(`My Super Base API listening on http://${config.host}:${config.port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();
