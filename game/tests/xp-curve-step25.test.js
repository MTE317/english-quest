// Release gate: verify the public balance configuration, not a preview override.
process.env.EQ_STEP25_LIVE = '1';
await import('../verification/growth-step25/experience.test.mjs');
