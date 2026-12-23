import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { median, toLevels, type Levels, type Shapes } from './levels';
import { CALIBRATE_MS, type CameraClient, type FromCamera, type ToCamera } from './messages';
import { SlipDetector } from './slip-detector';

const INTERVAL_MS = 80;
/** 카메라를 끈 뒤 이만큼 쓰지 않으면 모델까지 메모리에서 내린다. */
const IDLE_CLOSE_MS = 60_000;
const CALIBRATE_MIN_SAMPLES = 20;

const video = document.querySelector('video')!;
let model: Promise<FaceLandmarker> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

// 모델은 한 번만 불러오고, 카메라가 꺼져 있는 동안에도 유지한다.
function loadModel(): Promise<FaceLandmarker> {
  model ??= FilesetResolver.forVisionTasks(chrome.runtime.getURL('wasm')).then((files) =>
    FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: chrome.runtime.getURL('models/face_landmarker.task'), delegate: 'CPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
    }),
  );
  model.catch(() => (model = null));
  return model;
}

/** 연결 하나. 연결되면 카메라를 켜고, 끊기면 끈다. */
class Session {
  private closed = false;
  private stream: MediaStream | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private detector: SlipDetector | null = null;
  private calibration: { startedAt: number | null; samples: Levels[] } | null = null;

  constructor(private readonly port: chrome.runtime.Port) {
    port.onMessage.addListener((message: ToCamera) => {
      if (message.type === 'calibrate') this.calibration = { startedAt: null, samples: [] };
      else this.detector = new SlipDetector(message.profile);
    });
    port.onDisconnect.addListener(() => this.stop());
    this.run().catch((error: unknown) => {
      if (this.closed) return;
      console.error('[표정 들킴]', error);
      this.send({ type: 'error', reason: error instanceof Error ? `${error.name}: ${error.message}` : String(error) });
      this.stop();
    });
  }

  close(): void {
    this.stop();
    this.port.disconnect();
  }

  private send(message: FromCamera): void {
    if (!this.closed) this.port.postMessage(message);
  }

  private stop(): void {
    this.closed = true;
    clearInterval(this.timer);
    this.stream?.getTracks().forEach((track) => track.stop());
    if (video.srcObject === this.stream) video.srcObject = null;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => window.close(), IDLE_CLOSE_MS);
  }

  private async run(): Promise<void> {
    const loading = loadModel();
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: 15 } });
    if (this.closed) return this.stop();
    video.srcObject = this.stream;
    await video.play();
    const landmarker = await loading;
    if (this.closed) return;

    this.send({ type: 'ready' });
    let lastFrame = -1;
    // 화면에 보이지 않는 문서라 requestAnimationFrame 대신 타이머를 쓴다.
    this.timer = setInterval(() => {
      if (video.currentTime === lastFrame) return;
      lastFrame = video.currentTime;
      const now = performance.now();
      const categories = landmarker.detectForVideo(video, now).faceBlendshapes[0]?.categories;
      this.onSample(now, categories ? Object.fromEntries(categories.map((c) => [c.categoryName, c.score])) : null);
    }, INTERVAL_MS);
  }

  private onSample(now: number, shapes: Shapes | null): void {
    const levels = shapes && toLevels(shapes);
    if ((this.port.name as CameraClient) === 'setup') this.send({ type: 'sample', shapes });
    if (this.calibration) {
      this.calibrate(now, levels, this.calibration);
      return;
    }
    const slip = this.detector?.push(now, levels);
    if (slip) this.send({ type: 'slip', slip });
  }

  private calibrate(now: number, levels: Levels | null, calibration: { startedAt: number | null; samples: Levels[] }): void {
    if (calibration.startedAt === null) {
      calibration.startedAt = now;
      this.send({ type: 'calibrating' });
    }
    if (levels) calibration.samples.push(levels);
    if (now - calibration.startedAt < CALIBRATE_MS) return;
    this.calibration = null;
    if (calibration.samples.length < CALIBRATE_MIN_SAMPLES) this.send({ type: 'calibrate-failed' });
    else this.send({ type: 'calibrated', baseline: median(calibration.samples) });
  }
}

let active: Session | null = null;

chrome.runtime.onConnect.addListener((port) => {
  active?.close();
  clearTimeout(idleTimer);
  active = new Session(port);
});
