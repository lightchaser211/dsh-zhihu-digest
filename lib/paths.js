import path from 'node:path';
import os from 'node:os';

/** DSH home directory (the same one the running harness uses). */
export function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
}

/** Private storage for this plugin: credentials fallback, caches, generated reports. */
export function storageDir(...segments) {
  return path.join(dshHome(), 'storages', 'zhihu-digest', ...segments);
}

export function reportDir() {
  return storageDir('reports');
}

export function prefsPath() {
  return storageDir('prefs.json');
}

export function cookieFallbackPath() {
  return storageDir('cookie.json');
}
