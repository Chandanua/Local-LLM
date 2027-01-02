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
  app.locals.watchBox();
  const missing = missingLanguageData(tessdataDir, ocrLang);
  if (missing.length) {
    console.warn(`[startup] WARNING: OCR language data missing in ${tessdataDir}. Fix: put ${missing.map((l) => `${l}.traineddata`).join(', ')} there (see README). Images cannot be read until then.`);
  }
});

// Stop the OCR worker thread before leaving.
const leave = () => app.locals.shutdown()
  .catch((err) => console.error('[shutdown] failed:', err))
  .finally(() => process.exit(0));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, leave);
// P5.4: Windows delivers no SIGTERM, so the desktop app starts this process with a pipe on stdin and closes it to say "stop": the same clean
// shutdown (jobs re-queued, workers and the database closed) instead of a hard kill. Off unless the desktop app asks for it.
if (process.env.JARVIS_PARENT_STDIN === '1') {
  process.stdin.once('end', leave);
  process.stdin.resume();
}
