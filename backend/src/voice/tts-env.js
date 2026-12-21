// P5.2: how the worker points transformers.js at the model folder. transformers.js refuses to start when local AND remote models are both
// switched off (even if the files are in its cache), so "offline" is expressed as: local models on, localModelPath = the folder that
// `npm run tts:fetch` filled (its layout is the same as the cache's), remote models off. A missing file is then an error, never a download.
export function applyModelEnv(env, { cacheDir, allowRemote = false }) {
  env.cacheDir = cacheDir;
  env.localModelPath = cacheDir;
  env.allowLocalModels = true;
  env.allowRemoteModels = allowRemote === true;
  return env;
}
