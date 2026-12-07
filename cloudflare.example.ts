export default {
  accountId: '00000000000000000000000000000000',
  worker: {
    name: 'tokyo-trip-planner',
    compatibilityDate: '2026-11-10',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: './backend/src/index.js',
    env: { DB: { type: 'd1', id: '00000000-0000-4000-8000-000000000000' }, ASSETS: { type: 'assets' }, SETUP_KEY: { type: 'secret' }, GOOGLE_PLACES_API_KEY: { type: 'secret' } },
    assets: { runWorkerFirst: true },
    observability: { enabled: true, traces: { enabled: true, headSamplingRate: 0.01 }, logs: { enabled: true, headSamplingRate: 1 } },
  },
};
