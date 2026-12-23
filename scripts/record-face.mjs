// 개발용 크롬에 측정 안내 화면을 띄우고, 표정별 수치를 모은다. 영상은 저장하지 않는다.
// 사용: node scripts/record-face.mjs start  |  node scripts/record-face.mjs save 저장할파일.json
// 점검용으로 REPS와 READ_MS를 줄일 수 있다.
import { writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer';

const [command, file] = process.argv.slice(2);
const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9333', defaultViewport: null });

function guide({ reps, readMs }) {
  const HOLD_MS = 2200;
  const REST_MS = 2200;
  const CUE = { smile: ['활짝 웃기', '😄'], surprise: ['깜짝 놀라기', '😲'], frown: ['미간 찡그리기', '😠'] };
  const PASSAGE =
    '창밖으로 비가 내리고 있었다. 그녀는 우산을 접어 문 옆에 세워 두고, 젖은 소매를 두어 번 털었다. 늦어서 미안. 버스가 안 오더라. 맞은편 의자를 당겨 앉은 그녀가 메뉴판을 펼쳤다. 한참을 들여다보더니 결국 늘 먹던 걸 골랐다. 너는 뭐 먹을래? 여기 새로 나온 것도 있던데. 대답을 기다리는 동안 그녀는 물컵을 만지작거렸다. 창가 자리는 조금 서늘했고, 주방에서는 그릇 부딪치는 소리가 들려왔다. 그러고 보니 우리 여기 처음 왔을 때도 비 왔었지. 그때 네가 우산을 두고 가서 다시 돌아왔잖아. 그녀는 메뉴판을 덮고 종업원을 불렀다.';

  const screen = document.createElement('div');
  screen.style.cssText =
    'position:fixed;inset:0;z-index:9;display:grid;place-content:center;justify-items:center;gap:16px;padding:32px;background:#151516;color:#fff;text-align:center';
  screen.innerHTML =
    '<div id="r-face" style="font-size:96px;line-height:1.2"></div><div id="r-title" style="font-size:40px;line-height:1.3;font-weight:600"></div><div id="r-sub" style="max-width:560px;font-size:18px;line-height:1.8;color:#ccc"></div><button id="r-start" class="button primary" style="padding:0 32px">시작</button>';
  document.body.append(screen);
  const show = (emoji, title, sub) => {
    screen.querySelector('#r-face').textContent = emoji;
    screen.querySelector('#r-title').textContent = title;
    screen.querySelector('#r-sub').textContent = sub;
  };
  show('🙂', '표정 측정', '화면에 나오는 표정을 따라 하면 돼요. 약 3분 걸리고, 영상은 저장하지 않아요.');

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  screen.querySelector('#r-start').onclick = async (event) => {
    event.target.remove();
    const data = { samples: [], baseline: null, done: false };
    window.faceRecording = data;
    let label = 'prepare';
    let rep = 0;
    show('📷', '카메라 준비 중', '');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stream.getTracks().forEach((t) => t.stop());
      if ((await chrome.runtime.sendMessage({ type: 'ensure-offscreen' })) !== true) throw new Error('offscreen 실패');
      const port = chrome.runtime.connect({ name: 'setup' });
      await new Promise((resolve, reject) => {
        port.onMessage.addListener((m) => {
          if (m.type === 'sample') data.samples.push({ t: Math.round(performance.now()), label, rep, shapes: m.shapes });
          if (m.type === 'calibrating') show('😐', '무표정', '3초 동안 그대로 있어 주세요');
          if (m.type === 'calibrated') resolve((data.baseline = m.baseline));
          if (m.type === 'calibrate-failed') reject(new Error('얼굴이 안 보였어요'));
          if (m.type === 'error') reject(new Error(m.reason));
        });
        port.postMessage({ type: 'calibrate' });
      });
      const order = Array.from({ length: reps }, () => ['smile', 'surprise', 'frown']).flat();
      for (const [i, key] of order.entries()) {
        rep = Math.floor(i / 3);
        label = 'rest';
        show('😐', '무표정', `${i + 1} / ${order.length}`);
        await sleep(REST_MS);
        label = key;
        show(CUE[key][1], CUE[key][0], `${i + 1} / ${order.length}`);
        await sleep(HOLD_MS);
      }
      label = 'rest';
      show('😐', '무표정', '이제 글을 읽을 차례예요');
      await sleep(3000);
      label = 'reading';
      show('', '평소처럼 읽어 주세요', PASSAGE);
      await sleep(readMs);
      port.disconnect();
      data.done = true;
      show('✅', '끝났어요', '이 창은 닫지 말고 "했어"라고 알려 주세요');
    } catch (error) {
      data.error = String(error);
      show('⚠️', '문제가 생겼어요', String(error));
    }
  };
}

if (command === 'start') {
  const extension = [...(await browser.extensions()).values()].find((e) => e.name === '표정 들킴');
  const page = await browser.newPage();
  await page.goto(`chrome-extension://${extension.id}/options.html`);
  await page.evaluate(guide, { reps: Number(process.env.REPS ?? 10), readMs: Number(process.env.READ_MS ?? 40_000) });
  await page.bringToFront();
} else {
  for (const page of await browser.pages()) {
    if (!page.url().endsWith('/options.html')) continue;
    const data = await page.evaluate(() => window.faceRecording ?? null);
    if (!data) continue;
    const count = {};
    for (const s of data.samples) count[s.label] = (count[s.label] ?? 0) + 1;
    console.log('완료', data.done, '오류', data.error ?? '없음', '측정 수', count);
    writeFileSync(file, JSON.stringify(data));
  }
}
await browser.disconnect();
