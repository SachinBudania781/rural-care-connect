import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '127.0.0.1';
const { app } = createApp({
  databasePath: process.env.DATABASE_PATH,
  seedSampleData: process.env.SEED_SAMPLE_DATA === 'true',
  secureCookie: process.env.COOKIE_SECURE === 'true',
  trustProxy: process.env.TRUST_PROXY === '1' ? 1 : false,
  warmBriefs: process.env.WARM_BRIEFS === 'true',
});

app.listen(port, host, () => console.log(`CareBrief is listening on http://${host}:${port}`));
