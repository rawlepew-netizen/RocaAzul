import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');

if (!fs.existsSync(manifestPath)) {
  console.error('No se encontró AndroidManifest.xml. Ejecuta primero "npx cap add android".');
  process.exit(1);
}

// 1. Add GPS permissions and cleartext support to AndroidManifest.xml
let manifest = fs.readFileSync(manifestPath, 'utf-8');

if (!manifest.includes('android:usesCleartextTraffic=')) {
  manifest = manifest.replace(
    '<application',
    '<application\n        android:usesCleartextTraffic="true"',
  );
}

const requiredPermissions = [
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_FINE_LOCATION',
];

for (const perm of requiredPermissions) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace(
      '</manifest>',
      `    <uses-permission android:name="${perm}" />\n</manifest>`,
    );
  }
}

fs.writeFileSync(manifestPath, manifest, 'utf-8');

// 2. Replace default Capacitor launcher icons with Blue Rock icons
const icon512 = path.join(rootDir, 'public', 'pwa-512x512.png');
const icon192 = path.join(rootDir, 'public', 'pwa-192x192.png');

if (fs.existsSync(icon512) && fs.existsSync(resDir)) {
  const anyDpiDir = path.join(resDir, 'mipmap-anydpi-v26');
  if (fs.existsSync(anyDpiDir)) {
    fs.rmSync(anyDpiDir, {recursive: true, force: true});
  }

  for (const entry of fs.readdirSync(resDir)) {
    if (!entry.startsWith('mipmap-')) continue;
    const mipmapPath = path.join(resDir, entry);
    if (!fs.statSync(mipmapPath).isDirectory()) continue;

    const srcIcon =
      (entry.includes('mdpi') || entry.includes('hdpi')) && fs.existsSync(icon192)
        ? icon192
        : icon512;

    for (const targetName of ['ic_launcher.png', 'ic_launcher_round.png']) {
      fs.copyFileSync(srcIcon, path.join(mipmapPath, targetName));
    }
  }
}

console.log('Android preparado correctamente para Blue Rock Reparto.');
