import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '127.0.0.1';
const { app } = createApp({
  databasePath: process.env.DATABASE_PATH,
  demoMode: process.env.DEMO_MODE !== 'false',
  secureCookie: process.env.COOKIE_SECURE === 'true',
});

app.listen(port, host, () => console.log(`Rural Care Connect is listening on http://${host}:${port}`));
