import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const [list = 'shots.json', out = 'lab-out', realm = ''] = process.argv.slice(2), PORT = 5191, KIT = '/tmp/lab-browser';
const run = (command, args, options = {}) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { stdio: 'inherit', ...options });
  child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${command} ended with ${code}`))));
});

if (!existsSync(`${KIT}/ready`)) {
  mkdirSync(KIT, { recursive: true });
  await run('npm', ['install', '--silent', '--prefix', KIT, 'playwright@1.66.1']);
  await run('npx', ['--prefix', KIT, 'playwright', 'install', '--with-deps', 'chromium'], { cwd: KIT, stdio: 'ignore' });
  writeFileSync(`${KIT}/ready`, 'yes');
}
const { chromium } = createRequire(`${KIT}/package.json`)('playwright');
mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
let failed = false, browser = null;
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: Number(process.env.WIDE ?? 960), height: Number(process.env.TALL ?? 540) } }), from = Date.now();
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) console.log(`page ${message.type()}: ${message.text().slice(0, 1200)}`); });
  await page.addInitScript(() => {
    const tell = console.error;
    console.error = (...told) => tell(...told, String(new Error().stack).split('\n').slice(2, 9).map((line) => line.trim().replace(/http:\/\/localhost:\d+/, '')).join(' < '));
  });
  page.on('pageerror', (error) => console.log(`page threw: ${error.stack ?? error.message}`));
  for (let attempt = 0; ; attempt++) {
    try { await page.goto(`http://localhost:${PORT}/tools/voyage-lab/index.html?${realm ? `realm=${realm}` : ''}`); break; } catch (error) {
      if (attempt > 40) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  await page.waitForFunction(() => window.lab !== undefined, null, { timeout: 420000 });
  const trouble = await page.evaluate(() => window.lab.error);
  if (trouble) throw new Error(trouble);
  console.log(`open after ${((Date.now() - from) / 1000).toFixed(0)} s`);
  console.log(await page.evaluate(() => window.lab.told));
  for (const { name, v, ...shot } of JSON.parse(readFileSync(list, 'utf8'))) {
    const start = Date.now(), told = await page.evaluate(([at, options]) => window.lab.shoot(at, options), [v, shot]);
    await page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 88, timeout: 120000 });
    console.log(`${name}: ${told}, ${((Date.now() - start) / 1000).toFixed(1)} s`);
  }
} catch (error) {
  failed = true;
  console.log(String(error.stack ?? error).slice(0, 3000));
} finally {
  await browser?.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
