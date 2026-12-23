import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 가상 웹캠을 쓰는 크롬에 dist를 설치하고 설정 페이지를 연다. */
export async function launch() {
  const video = process.env.FACE_VIDEO;
  assert(video, 'FACE_VIDEO에 웃는 얼굴과 무표정이 번갈아 나오는 mjpeg 파일 경로를 넣어 주세요.');
  const browser = await puppeteer.launch({
    headless: true,
    enableExtensions: [resolve('dist')],
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${resolve(video)}`,
    ],
  });
  const extension = [...(await browser.extensions()).values()].find((e) => e.name === '표정 들킴');
  assert(extension, '익스텐션이 설치되지 않음');
  const options = await browser.newPage();
  await options.goto(`chrome-extension://${extension.id}/options.html`);
  return { browser, options };
}

/** Offscreen Document의 영상 연결을 직접 보고 카메라가 켜져 있는지 판단한다. */
export async function cameraOn(browser) {
  const target = browser.targets().find((t) => t.url().endsWith('/offscreen.html'));
  if (!target) return false;
  const page = await target.asPage();
  return page.evaluate(() => {
    const stream = document.querySelector('video').srcObject;
    return Boolean(stream?.getTracks().some((track) => track.readyState === 'live'));
  });
}

/** 영상에서 웃지 않는 동안의 수치로 무표정을 정해 저장한다. */
export async function saveNeutral(options) {
  await options.bringToFront();
  await options.evaluate(async () => {
    await chrome.runtime.sendMessage({ type: 'ensure-offscreen' });
    const port = chrome.runtime.connect({ name: 'setup' });
    const samples = [];
    port.onMessage.addListener((m) => m.type === 'sample' && m.shapes && samples.push(m.shapes));
    while (samples.length < 90) await new Promise((r) => setTimeout(r, 200));
    port.disconnect();
    const both = (s, name) => (s[`${name}Left`] + s[`${name}Right`]) / 2;
    const levels = samples.map((s) => ({
      smile: both(s, 'mouthSmile'),
      browUp: s.browInnerUp,
      eyeWide: both(s, 'eyeWide'),
      browDown: both(s, 'browDown'),
      jawOpen: s.jawOpen,
    }));
    const calm = levels.sort((a, b) => a.smile - b.smile).slice(0, 30);
    const middle = (key) => calm.map((l) => l[key]).sort((a, b) => a - b)[15];
    const baseline = Object.fromEntries(Object.keys(calm[0]).map((key) => [key, middle(key)]));
    await chrome.storage.local.set({ baseline });
  });
}
