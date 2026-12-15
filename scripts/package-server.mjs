// Backend-only deployment source; deliberately excludes media, tools and secrets.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
const root = resolve(import.meta.dirname, '..');
const output = resolve(root, 'test-artifacts/public-server');
const stage = resolve(output, `source-${new Date().toISOString().replace(/[^0-9]/g, '')}`);
mkdirSync(stage, { recursive: true });
const files = ['backend/Cargo.toml', 'backend/Cargo.lock'];
for (const name of readdirSync(resolve(root, 'backend/assets'))) files.push(`backend/assets/${name}`);
for (const directory of ['backend/src', 'backend/tests']) {
  for (const name of readdirSync(resolve(root, directory))) if (name.endsWith('.rs')) files.push(`${directory}/${name}`);
}
files.push('docs/PUBLIC_SERVER.md', 'docs/RENDER_DEPLOYMENT.md', 'deploy/server/README.md', 'deploy/server/gitignore', 'deploy/server/northflank.env.example');
const manifest = [];
for (const path of files) {
  const bytes = readFileSync(resolve(root, path));
  const destination = path.startsWith('deploy/server/') ? path.slice('deploy/server/'.length).replace(/^gitignore$/, '.gitignore') : path;
  const target = resolve(stage, destination); mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, bytes);
  manifest.push({ path: destination, sha256: createHash('sha256').update(bytes).digest('hex') });
}
writeFileSync(resolve(stage, 'manifest.json'), JSON.stringify({ scope: 'backend-only source, not a deployed or Linux-verified build', files: manifest }, null, 2));
const archive = `${stage}.zip`;
const result = spawnSync('tar.exe', ['-a', '-cf', archive, '-C', stage, '.'], { windowsHide: true, encoding: 'utf8' });
if (result.status !== 0) throw Error(`Archive failed: ${result.stderr || result.error}`);
console.log(JSON.stringify({ archive, sourceFiles: files.length, excluded: 'media, .tools, native binaries, env files, account credentials' }, null, 2));
