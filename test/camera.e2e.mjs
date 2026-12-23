// 설정 페이지의 처음 준비와 내 표정 등록 안내가 끝까지 되고, 끝나면 카메라가 꺼지는지 확인한다.
// 사용: FACE_VIDEO=/경로/얼굴.mjpeg npm run test:e2e
import assert from 'node:assert/strict';
import { cameraOn, launch, saveNeutral, sleep } from './browser.mjs';

const { browser, options } = await launch();
const title = (page = options) => page.$eval('#title', (e) => e.textContent);
const waitTitle = (part, page = options, timeout = 20_000) =>
  page.waitForFunction((p) => document.querySelector('#title').textContent.includes(p), { timeout, polling: 50 }, part);
const read = (key) => options.evaluate(async (k) => (await chrome.storage.local.get(k))[k] ?? null, key);
const shot = async (name, page = options) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

try {
  // 처음에는 무표정만 재고, 끝나면 모드가 켜지고 바로 표정을 지어 볼 수 있다.
  await waitTitle('표정을 들켜 볼까요?');
  await shot('setup-1');
  await options.click('#action');
  await waitTitle('무표정으로');
  await sleep(1000);
  const filled = await options.$eval('#bar', (e) => e.offsetWidth / e.parentElement.offsetWidth);
  assert(filled > 0.1 && filled < 0.9, `막대가 천천히 차지 않음: ${filled}`);
  await shot('setup-2');
  await waitTitle('준비 끝!');
  await shot('setup-3');
  assert.deepEqual(Object.keys(await read('baseline')).sort(), ['browDown', 'browUp', 'eyeWide', 'jawOpen', 'smile']);
  assert.equal(await cameraOn(browser), true);

  // 다음에 열면 표정이 잘 안 잡히는지 묻는다.
  // 영상에 웃는 얼굴이 섞여 있어서, 웃지 않는 동안만 골라 무표정을 다시 정한다.
  await saveNeutral(options);
  // 대화방에서 열었으면, 마칠 때 그 방의 모드를 켜고 그 방으로 돌려보낸다.
  const from = await browser.newPage();
  await options.bringToFront();
  const [tab] = await options.evaluate(() => chrome.tabs.query({ url: undefined, active: false }));
  await options.evaluate((tabId) => chrome.storage.session.set({ origin: { room: { id: 'test', name: '유나은' }, tabId } }), tab.id);
  await options.reload();
  await waitTitle('표정이 잘 안 잡히나요?');
  await shot('register-1');
  await options.click('#link');
  await options.waitForFunction(() => document.querySelector('#title').textContent === '웃음', { timeout: 20_000, polling: 50 });
  await shot('try-smile');
  await waitTitle('웃음이 사라짐');

  // 등록을 도중에 그만두면 아무것도 바꾸지 않는다.
  const before = await read('baseline');
  await options.click('#link');
  await waitTitle('활짝 웃어');
  await shot('register-2');
  await options.click('#link');
  await sleep(500);
  assert.equal(await title(), '표정이 잘 안 잡히나요?');
  assert.equal(await cameraOn(browser), false, '등록을 그만뒀는데 카메라가 켜져 있음');
  assert.equal(await read('scale'), null);
  assert.deepEqual(await read('baseline'), before);

  // 가상 웹캠은 안내와 시점이 맞지 않아서, 표정 수치를 직접 넣는다.
  // 처음에는 계속 무표정이고, expressive를 켜면 옅게 웃고 놀란다. 찡그림은 끝까지 안 보인다.
  assert.equal(await read('room:test'), null);
  const acting = await browser.newPage();
  await acting.evaluateOnNewDocument(() => {
    chrome.runtime.connect = () => {
      const listeners = [];
      const emit = (message) => listeners.forEach((f) => f(message));
      const timer = setInterval(() => {
        const cue = document.querySelector('#title').textContent;
        const { baseline } = window.savedNeutral;
        const smile = baseline.smile + (window.expressive && cue.includes('활짝') ? 0.3 : 0);
        const jawOpen = baseline.jawOpen + (window.expressive && cue.includes('깜짝') ? 0.9 : 0);
        const shapes = {
          mouthSmileLeft: smile, mouthSmileRight: smile, jawOpen, browInnerUp: baseline.browUp,
          eyeWideLeft: baseline.eyeWide, eyeWideRight: baseline.eyeWide,
          browDownLeft: baseline.browDown, browDownRight: baseline.browDown,
        };
        emit({ type: 'sample', shapes });
      }, 80);
      return {
        postMessage(message) {
          if (message.type !== 'calibrate') return;
          setTimeout(() => emit({ type: 'calibrating' }), 100);
          setTimeout(() => emit({ type: 'calibrated', baseline: window.savedNeutral.baseline }), 3100);
        },
        disconnect: () => clearInterval(timer),
        onMessage: { addListener: (f) => listeners.push(f) },
        onDisconnect: { addListener() {} },
      };
    };
  });
  await acting.goto(options.url());
  await acting.evaluate(async () => { window.savedNeutral = await chrome.storage.local.get('baseline'); });
  await acting.bringToFront();
  await acting.click('#action');
  await waitTitle('표정이 잘 안 보였어요', acting, 60_000);
  await shot('register-missed', acting);
  assert.equal(await read('scale'), null, '하나도 못 읽었는데 등록됨');
  await acting.evaluate(() => { window.expressive = true; });
  await acting.click('#action');
  await waitTitle('깜짝', acting);
  await shot('register-3', acting);
  await waitTitle('미간을', acting);
  await shot('register-4', acting);
  await waitTitle('내 얼굴에 맞췄어요', acting, 60_000);
  await shot('register-5', acting);
  const learned = await read('scale');
  console.log('등록 결과:', await acting.$eval('#text', (e) => e.textContent), JSON.stringify(learned));
  assert(learned.smile < 1, '웃음이 옅은데 기준이 낮아지지 않음');
  assert.equal(learned.frown, 1, '안 보인 표정은 기본 기준이어야 함');
  assert.equal(await read('room:test'), true, '등록을 마쳤는데 그 방의 모드가 꺼져 있음');
  assert.equal(await acting.$eval('#zeta', (e) => e.textContent), '유나은에게 돌아가기');
  await acting.click('#zeta');
  await acting.waitForFunction(() => document.hidden, { timeout: 5000, polling: 50 });
  await from.close();
  await acting.close();

  await options.bringToFront();
  await options.click('#link');
  await waitTitle('웃음');
  const other = await browser.newPage();
  await other.bringToFront();
  await sleep(800);
  assert.equal(await cameraOn(browser), false, '설정 페이지를 벗어났는데 카메라가 켜져 있음');
  console.log('설정 페이지 통과');
} finally {
  await browser.close();
}
