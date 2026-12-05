import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  headless: false,
  executablePath: '/usr/bin/chromium',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.screenshot({ path: '/home/ubuntu/NookPlay-v3/artifacts/00-boot.png' });
// Wake the app and dismiss the ready gate.
await page.mouse.click(640, 360);
await page.waitForTimeout(900);
await page.screenshot({ path: '/home/ubuntu/NookPlay-v3/artifacts/01-menu.png' });
// The library is the default screen. Choose Sumo to demonstrate the shared
// action input, compact HUD and shrinking arena in a real round.
await page.mouse.click(480, 320);
await page.waitForTimeout(450);
await page.screenshot({ path: '/home/ubuntu/NookPlay-v3/artifacts/03-game-sheet.png' });
await page.mouse.click(640, 340);
await page.waitForTimeout(900);
await page.screenshot({ path: '/home/ubuntu/NookPlay-v3/artifacts/04-countdown.png' });
await page.mouse.click(640, 468);
await page.waitForTimeout(900);
await page.screenshot({ path: '/home/ubuntu/NookPlay-v3/artifacts/04-countdown.png' });
// Exercise two player touch zones during the live round.
for (const [x, y] of [[220, 440], [980, 440], [320, 500], [880, 500], [220, 440], [980, 440]]) {
  await page.mouse.down({ x, y });
  await page.waitForTimeout(160);
  await page.mouse.up({ x, y });
  await page.waitForTimeout(220);
}
await page.waitForTimeout(900);
await page.screenshot({ path: '/home/ubuntu/NookPlay-v3/artifacts/05-live-round.png' });
await page.waitForTimeout(1500);
await page.screenshot({ path: '/home/ubuntu/NookPlay-v3/artifacts/06-result.png' });
await browser.close();
