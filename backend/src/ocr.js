// Offline OCR with one reused worker (P1.6, audit M4, L1). Language data is read from a local folder and
// never downloaded. Images are processed one at a time; a slow or crashed worker is replaced.
import fs from 'fs';
import path from 'path';
import Tesseract from 'tesseract.js';
import { createJobQueue } from './job-queue.js';

export const OCR_TIMEOUT_MS = 60000;

// Languages of "eng+deu" whose <lang>.traineddata file is not in the folder.
export function missingLanguageData(tessdataDir, lang) {
  return lang.split('+').filter((l) => !fs.existsSync(path.join(tessdataDir, `${l}.traineddata`)));
}

export function createOcr({ lang, tessdataDir, timeoutMs = OCR_TIMEOUT_MS, createWorker = Tesseract.createWorker }) {
  let ready = null; // promise of an initialised worker
  let current = null; // the same worker, available even while it is still loading a language

  const discard = () => {
    const worker = current;
    current = null;
    ready = null;
    worker?.terminate().catch(() => {});
  };

  const start = async () => {
    const missing = missingLanguageData(tessdataDir, lang);
    if (missing.length) {
      throw new Error(`OCR language data not found: ${missing.map((l) => `${l}.traineddata`).join(', ')} in ${tessdataDir}`);
    }
    console.log(`[ocr] starting worker: lang=${lang} langPath=${tessdataDir}`);
    const worker = await createWorker({
      langPath: tessdataDir,
      cachePath: tessdataDir,
      cacheMethod: 'readOnly', // read the local file, never write or download
      gzip: false,
      errorHandler: (err) => console.error('[ocr] worker error:', err), // without this a failed job throws globally
    });
    current = worker;
    // A crashed worker thread must not take the server down; the job that was running times out.
    worker.worker?.on?.('error', (err) => {
      console.error('[ocr] worker crashed:', err);
      discard();
    });
    await worker.loadLanguage(lang);
    await worker.initialize(lang);
    return worker;
  };

  const getWorker = () => {
    if (!ready) {
      ready = start();
      ready.catch(() => discard()); // try again with a new worker next time
    }
    return ready;
  };

  const queue = createJobQueue({ timeoutMs, onTimeout: discard });

  return {
    recognize: (buffer) =>
      queue.run(async () => {
        const worker = await getWorker();
        const result = await worker.recognize(buffer, {}, { text: true });
        return result?.data?.text ?? '';
      }),
    async shutdown() {
      const worker = current;
      current = null;
      ready = null;
      await worker?.terminate();
    },
  };
}
