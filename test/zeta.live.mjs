// 로그인한 개발용 크롬에서, 실제 제타 대화방으로 확인한다. 대화방에 메시지 두 개가 실제로 전송된다.
// 먼저 FACE_VIDEO=/경로/얼굴.mjpeg npm run dev:browser 로 가상 웹캠을 쓰는 크롬을 띄운다.
// 사용: ROOM=대화방ID node test/zeta.live.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer';
import { cameraOn, saveNeutral, sleep } from './browser.mjs';

const room = process.env.ROOM;
assert(room, 'ROOM에 시험용 대화방 ID를 넣어 주세요.');

const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9333', defaultViewport: null });
const extension = [...(await browser.extensions()).values()].find((e) => e.name === '표정 들킴');
const options = await browser.newPage();
await options.goto(`chrome-extension://${extension.id}/options.html`);
const before = await options.evaluate(() => chrome.storage.local.get(null));
await options.evaluate((key) => chrome.storage.local.remove(['scale', key]), `room:${room}`);
await saveNeutral(options);

const page = await browser.newPage();
try {
  await page.goto(`https://zeta-ai.io/ko/rooms/${room}`, { waitUntil: 'domcontentloaded' });
  await page.bringToFront();
  const element = await page.waitForSelector('iframe[title="scene"]', { timeout: 20_000 });
  const frame = await element.contentFrame();
  await frame.waitForSelector('textarea[name="message"]', { timeout: 20_000 });

  const waitChip = (text) =>
    frame.waitForFunction((t) => document.querySelector('#face-slip-chip')?.shadowRoot.querySelector('span').textContent === t, { timeout: 40_000, polling: 100 }, text);
  const replyDone = () =>
    frame.waitForFunction(() => document.querySelector('[data-testid="chat-send-button"]')?.disabled === false, { timeout: 90_000 });
  const say = async (text) => {
    await (await frame.waitForSelector('textarea[name="message"]')).click();
    await page.keyboard.type(text);
    await sleep(300);
    await page.keyboard.press('Enter');
  };
  const rows = () =>
    frame.evaluate(() =>
      [...document.querySelectorAll('[role=log] [data-key]')].map((r) => ({
        mine: Boolean(r.querySelector('.bg-bubble-user')),
        text: r.innerText.replace(/\s+/g, ' '),
      })),
    );
  const shot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

  // 처음 들어온 방의 카드에서 켠다.
  const title = await frame.waitForFunction(() => document.querySelector('#face-slip-invite')?.shadowRoot.querySelector('h2').textContent, { timeout: 20_000 });
  const READING = `${(await title.jsonValue()).split(' 당신의')[0]} 지켜보는 중 · 답을 쓰면 멈춰요`;
  await shot('invite');
  await frame.evaluate(() => document.querySelector('#face-slip-invite').shadowRoot.querySelector('button').click());
  await sleep(1500);
  assert.equal(await cameraOn(browser), false, '답장이 없는데 카메라가 켜져 있음');
  await shot('chip-idle');

  await say('나 이제 자려고.');
  await waitChip(READING);
  assert.equal(await cameraOn(browser), true);
  await shot('chip-reading');
  await replyDone();
  await sleep(6000);

  await (await frame.waitForSelector('textarea[name="message"]')).click();
  await page.keyboard.type('어, ');
  await waitChip('표정을 들켰어요');
  await shot('chip-caught');
  for (let i = 0; i < 40 && (await cameraOn(browser)); i++) await sleep(250);
  assert.equal(await cameraOn(browser), false, '답을 쓰기 시작했는데 카메라가 켜져 있음');
  await say('그러든가.');
  await sleep(1500);
  const sent = (await rows()).filter((r) => r.mine).at(-1).text;
  console.log('보낸 메시지:', sent);
  assert.match(sent, /어, 그러든가\. .*그 말을 듣는/);
  await replyDone();
  console.log('답장:', (await rows()).at(-1).text);
  console.log('통과');
} finally {
  await options.evaluate(async (stored) => {
    await chrome.storage.local.clear();
    await chrome.storage.local.set(stored);
  }, before);
  await page.close();
  await options.close();
  await browser.disconnect();
}
