// Starts the backend: validated config, the app (app.js), then listen, startup checks and clean shutdown.
import { loadConfig, redactedSummary } from './src/config/index.js';
import { runStartupChecks } from './src/health.js';
import { missingLanguageData } from './src/ocr.js';
import { createApp } from './app.js';

// All settings come from the validated config module (P1.3). A bad value throws here, before anything starts.
const config = loadConfig(process.env);
const app = createApp(config);
const { host, port, tessdataDir, ocrLang } = config;

process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});

// Audit H1: config refuses any HOST that is not loopback, so this never listens on the Wi-Fi/LAN interfaces.
app.listen(port, host, () => {
  console.log(`Backend listening on http://${host}:${port} (loopback only, token required)`);
  console.log('[config]', JSON.stringify(redactedSummary(config)));
  runStartupChecks(config).catch((err) => console.error('[startup] checks failed:', err));
  const missing = missingLanguageData(tessdataDir, ocrLang);
  if (missing.length) {
    console.warn(`[startup] WARNING: OCR language data missing in ${tessdataDir}. Fix: put ${missing.map((l) => `${l}.traineddata`).join(', ')} there (see README). Images cannot be read until then.`);
  }
});

// Stop the OCR worker thread before leaving.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    app.locals.shutdown()
      .catch((err) => console.error('[ocr] shutdown failed:', err))
      .finally(() => process.exit(0));
  });
}
