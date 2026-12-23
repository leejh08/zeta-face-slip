// dist를 설치한 개발용 크롬을 띄운다. 로그인은 .dev-profile에 남아 다음에도 유지된다.
// FACE_VIDEO에 mjpeg 경로를 넣으면 실제 카메라 대신 그 영상을 쓴다.
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer';

const dist = resolve('dist');
const profile = resolve('.dev-profile');
const video = process.env.FACE_VIDEO;
const fakeCamera = video
  ? ['--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${resolve(video)}`]
  : [];
// 버전이 같으면 크롬이 예전에 빌드한 background.js를 계속 쓰므로 캐시를 지운다. 로그인 정보는 여기에 없다.
rmSync(resolve(profile, 'Default/Service Worker'), { recursive: true, force: true });

spawn(
  await puppeteer.executablePath(),
  [
    `--user-data-dir=${profile}`,
    `--load-extension=${dist}`,
    `--disable-extensions-except=${dist}`,
    '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=9333',
    ...fakeCamera,
    '--no-first-run',
    '--no-default-browser-check',
    'https://zeta-ai.io/ko',
  ],
  { detached: true, stdio: 'ignore' },
).unref();
