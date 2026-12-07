import { mkdir, copyFile, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { loadAndParseConfig } from '@cloudflare/config';
import { writeRootConfig, writeWorkerConfig, getWorkerBundleDir, getWorkerAssetsDir, readBuildOutput } from '@cloudflare/build-output-utils';
const root = process.cwd();
const parsed = await loadAndParseConfig(resolve(existsSync('cloudflare.config.ts') ? 'cloudflare.config.ts' : 'cloudflare.example.ts'), { isPreview: false });
if (!parsed.result.success) throw Error(JSON.stringify(parsed.result.error));
const config = parsed.result.data;
const bundle = getWorkerBundleDir(root);
const assets = getWorkerAssetsDir(root);
await mkdir(bundle, { recursive: true });
await mkdir(assets, { recursive: true });
await copyFile('backend/src/index.js', join(bundle, 'index.js'));
await copyFile('backend/src/places.js', join(bundle, 'places.js'));
for (const name of ['index.html', 'app.js', 'auth.js', 'sync.js', 'itinerary-model.js', 'checklist-model.js', 'nearby.js', 'styles.css', 'sw.js', 'manifest.webmanifest', 'data', 'icons']) {
  await cp(join('app', name), join(assets, name), { recursive: true });
}
await writeRootConfig(root, { accountId: config.accountId }, { isPreview: false });
await writeWorkerConfig({ root, config: config.worker, manifest: { type: 'complete', mainModule: 'index.js', modules: { 'index.js': { type: 'esm' }, 'places.js': { type: 'esm' } } } });
await readBuildOutput(root);
console.log('Cloudflare build verified');
