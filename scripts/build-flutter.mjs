import { cp, mkdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const flutterProject = join(root, 'flutter_app');
const webBuild = join(flutterProject, 'build', 'web');
const publicDir = join(root, 'public');
const flutter = process.env.FLUTTER_BIN || (process.platform === 'win32'
  ? join(process.env.USERPROFILE || '', 'flutter', 'bin', 'flutter.bat')
  : 'flutter');

function run(args) {
  const result = process.platform === 'win32'
    ? spawnSync(`call "${flutter}" ${args.join(' ')}`, {
        cwd: flutterProject,
        stdio: 'inherit',
        shell: true,
      })
    : spawnSync(flutter, args, { cwd: flutterProject, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(['pub', 'get']);
run(['build', 'web', '--release']);
await mkdir(publicDir, { recursive: true });
await cp(webBuild, publicDir, { recursive: true, force: true });

// Remove old PWA shell files so its service worker cannot serve stale screens.
for (const legacyFile of ['app.js', 'styles.css', 'sw.js', 'manifest.webmanifest']) {
  await rm(resolve(publicDir, legacyFile), { force: true });
}
await rm(resolve(publicDir, 'assets', 'icon.svg'), { force: true });
console.log('Flutter web release copied to public/.');
