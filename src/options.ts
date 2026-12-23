// 처음 준비와 내 표정 등록을 한 번에 한 가지씩 안내한다.
import { DEFAULT_SCALE, learnScale, toLevels, type Expression, type Levels, type Scale, type Shapes } from './levels';
import { subject } from './korean';
import {
  CALIBRATE_MS,
  readOrigin,
  readStored,
  saveChoice,
  toProfile,
  type CameraClient,
  type FromCamera,
  type Request,
  type Slip,
  type Stored,
  type ToCamera,
} from './messages';

const SLIP_NAME: Record<Slip, string> = {
  'smile-lost': '웃음이 사라짐',
  surprise: '놀람',
  frown: '찡그림',
  smile: '웃음',
};
const CUE: Record<Expression, string> = {
  smile: '활짝 웃어 주세요',
  surprise: '깜짝 놀라 주세요',
  frown: '미간을 찡그려 주세요',
};
const EXPRESSIONS: Expression[] = ['smile', 'surprise', 'frown'];
const REGISTER_ROUNDS = 2;
/** 안내를 보고 표정을 짓기까지 걸리는 시간. 이 동안의 값은 쓰지 않는다. */
const REACT_MS = 900;
const HOLD_MS = 1500;
const REST_MS = 1500;
const REGISTER_MS = CALIBRATE_MS + REGISTER_ROUNDS * EXPRESSIONS.length * (REST_MS + REACT_MS + HOLD_MS);

type Button = [label: string, onClick: () => void];
type Screen = {
  face?: Expression | 'neutral';
  title: string;
  text?: string;
  action?: Button;
  link?: Button;
  /** 제타로 가는 버튼을 보여 준다. */
  zeta?: boolean;
  /** 얼마나 왔는지 보여 준다. */
  progress?: boolean;
};

const find = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const face = find<SVGElement>('#face');
const title = find<HTMLElement>('#title');
const text = find<HTMLElement>('#text');
const progress = find<HTMLElement>('#progress');
const bar = find<HTMLElement>('#bar');
const action = find<HTMLButtonElement>('#action');
const zeta = find<HTMLAnchorElement>('#zeta');
const link = find<HTMLButtonElement>('#link');

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let stored: Stored = await readStored();
let origin = await readOrigin();
/** 이 연결이 있는 동안에만 카메라가 켜져 있다. */
let camera: chrome.runtime.Port | null = null;
let collecting: Levels[] | null = null;
let onNeutral: ((baseline: Levels | null) => void) | null = null;
/** 표정을 지어 보는 화면. 읽은 표정이 바뀔 때마다 다시 그린다. */
let trying: { intro: string; note: string; slip: Slip | null; faceVisible: boolean } | null = null;

function setButton(element: HTMLButtonElement, button?: Button): void {
  element.hidden = !button;
  element.textContent = button?.[0] ?? '';
  element.onclick = button?.[1] ?? null;
}

function show(screen: Screen): void {
  face.dataset.face = screen.face ?? 'neutral';
  title.textContent = screen.title;
  text.textContent = screen.text ?? '';
  progress.hidden = !screen.progress;
  zeta.hidden = !screen.zeta;
  zeta.textContent = origin ? `${origin.room.name}에게 돌아가기` : '제타로 가기';
  setButton(action, screen.action);
  setButton(link, screen.link);
}

/** 막대를 ms 동안 to(0~1)까지 채운다. */
function advance(to: number, ms: number): void {
  // 막대가 막 나타났을 때도 처음부터 차오르도록, 지금 너비를 먼저 그리게 한다.
  void bar.offsetWidth;
  bar.style.transitionDuration = `${ms}ms`;
  bar.style.width = `${to * 100}%`;
}

function stop(): void {
  camera?.disconnect();
  camera = null;
  collecting = null;
  onNeutral = null;
  trying = null;
  advance(0, 0);
}

function home(): void {
  stop();
  if (!stored.baseline) {
    show({
      title: '표정을 들켜 볼까요?',
      text: '답장을 읽다가 나도 모르게 지은 표정을 캐릭터가 알아채요. 먼저 무표정을 3초만 잴게요.',
      action: ['시작하기', () => void setUp()],
    });
    return;
  }
  show({
    title: '표정이 잘 안 잡히나요?',
    text: '안내에 따라 표정을 지으면 내 얼굴에 맞춰 읽어요. 30초쯤 걸려요.',
    action: ['내 표정 등록하기', () => void register()],
    link: ['지금 잘 읽히는지 보기', () => void check()],
  });
}

function fail(reason: string, hint: string, retry: () => void): void {
  stop();
  show({ title: reason, text: hint, action: ['다시 하기', retry] });
}

/** 기준을 저장하고, 대화방에서 왔으면 그 방의 모드를 켠다. */
async function save(change: Stored): Promise<void> {
  stored = { ...stored, ...change };
  await chrome.storage.local.set(change);
  if (origin) await saveChoice(origin.room.id, true);
}

function renderTrying(): void {
  if (!trying) return;
  const { intro, note, slip, faceVisible } = trying;
  show({
    face: slip === null || slip === 'smile-lost' ? 'neutral' : slip,
    title: slip ? SLIP_NAME[slip] : intro,
    text: faceVisible ? note : '얼굴이 안 보여요. 카메라를 봐 주세요.',
    zeta: true,
    link: [stored.scale ? '다시 등록하기' : '내 표정 등록하기', () => void register()],
  });
}

function startTrying(intro: string, note: string): void {
  const profile = toProfile(stored);
  if (!profile) return;
  trying = { intro, note, slip: null, faceVisible: true };
  camera?.postMessage({ type: 'watch', profile } satisfies ToCamera);
  renderTrying();
}

function onSample(shapes: Shapes | null): void {
  if (shapes) collecting?.push(toLevels(shapes));
  if (trying && trying.faceVisible !== (shapes !== null)) {
    trying.faceVisible = shapes !== null;
    renderTrying();
  }
}

/** 카메라를 켠다. 못 켜면 이유를 보여 주고 null을 돌려준다. */
async function openCamera(retry: () => void): Promise<chrome.runtime.Port | null> {
  stop();
  show({ title: '카메라를 준비하고 있어요' });
  try {
    // 카메라 허용 창은 화면에 보이는 페이지에서만 뜬다. 허용만 받고 바로 끈다.
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach((track) => track.stop());
  } catch (cause) {
    const denied = cause instanceof DOMException && cause.name === 'NotAllowedError';
    if (denied) fail('카메라를 허용해 주세요', '주소창 왼쪽의 아이콘을 누르면 바꿀 수 있어요.', retry);
    else fail('카메라를 쓸 수 없어요', '다른 앱이 카메라를 쓰고 있는지 확인해 주세요.', retry);
    return null;
  }
  const ok: unknown = await chrome.runtime.sendMessage({ type: 'ensure-offscreen' } satisfies Request);
  if (document.hidden) {
    home();
    return null;
  }
  const failed = () => fail('카메라를 쓸 수 없어요', '다른 앱이 카메라를 쓰고 있는지 확인해 주세요.', retry);
  if (ok !== true) {
    failed();
    return null;
  }
  const port = chrome.runtime.connect({ name: 'setup' satisfies CameraClient });
  camera = port;
  port.onMessage.addListener((message: FromCamera) => {
    if (camera !== port) return;
    if (message.type === 'sample') onSample(message.shapes);
    if (message.type === 'calibrated') onNeutral?.(message.baseline);
    if (message.type === 'calibrate-failed') onNeutral?.(null);
    if (message.type === 'slip' && trying) {
      trying.slip = message.slip;
      renderTrying();
    }
    if (message.type === 'error') {
      console.error('[표정 들킴]', message.reason);
      failed();
    }
  });
  // 제타 탭이 카메라를 가져갔다.
  port.onDisconnect.addListener(() => {
    if (camera === port) home();
  });
  return port;
}

/** 무표정을 잰다. 얼굴이 안 보이면 null. 막대는 재는 동안 share만큼 찬다. */
function measureNeutral(port: chrome.runtime.Port, share: number): Promise<Levels | null> {
  return new Promise((resolve) => {
    onNeutral = resolve;
    port.onMessage.addListener((message: FromCamera) => {
      if (message.type !== 'calibrating' || camera !== port) return;
      show({ title: '무표정으로 있어 주세요', text: '카메라를 편하게 봐 주세요.', progress: true, link: ['그만하기', home] });
      advance(share, CALIBRATE_MS);
    });
    port.postMessage({ type: 'calibrate' } satisfies ToCamera);
  });
}

const failFace = (retry: () => void) => fail('얼굴이 잘 안 보였어요', '밝은 곳에서 얼굴이 정면으로 보이게 해 주세요.', retry);

/** 처음 준비. 무표정만 재면 바로 쓸 수 있다. */
async function setUp(): Promise<void> {
  const retry = () => void setUp();
  const port = await openCamera(retry);
  if (!port) return;
  const baseline = await measureNeutral(port, 1);
  if (!baseline) return failFace(retry);
  await save({ baseline });
  if (camera !== port) return;
  startTrying(
    '준비 끝! 한번 웃어 보세요',
    origin
      ? `이제 ${subject(origin.room.name)} 답할 때 표정을 지켜봐요. 끄려면 대화방 메뉴에서 ‘표정 읽기’를 누르세요.`
      : '제타 대화방에 들어가면 표정을 보여줄지 물어봐요.',
  );
}

/** 표정을 차례로 짓게 하고 얼굴에 맞는 기준을 정한다. 도중에 멈추면 아무것도 바꾸지 않는다. */
async function register(): Promise<void> {
  const retry = () => void register();
  const port = await openCamera(retry);
  if (!port) return;
  const baseline = await measureNeutral(port, CALIBRATE_MS / REGISTER_MS);
  if (!baseline) return failFace(retry);

  let elapsed = CALIBRATE_MS;
  const step = async (cue: Expression | 'neutral', ms: number, into: Levels[] | null): Promise<boolean> => {
    collecting = into;
    show({
      face: cue,
      title: cue === 'neutral' ? '다시 무표정' : CUE[cue],
      text: cue === 'neutral' ? '' : '그대로 잠깐 있어 주세요.',
      progress: true,
      link: ['그만하기', home],
    });
    elapsed += ms;
    advance(elapsed / REGISTER_MS, ms);
    await sleep(ms);
    return camera === port;
  };

  const samples: Record<Expression, Levels[]> = { smile: [], surprise: [], frown: [] };
  for (let round = 0; round < REGISTER_ROUNDS; round++) {
    for (const expression of EXPRESSIONS) {
      if (!(await step('neutral', REST_MS, null))) return;
      if (!(await step(expression, REACT_MS, null))) return;
      if (!(await step(expression, HOLD_MS, samples[expression]))) return;
    }
  }
  collecting = null;

  const scale: Scale = { ...DEFAULT_SCALE };
  const missed: string[] = [];
  for (const expression of EXPRESSIONS) {
    const learned = learnScale(expression, samples[expression], baseline);
    if (learned === null) missed.push(SLIP_NAME[expression]);
    else scale[expression] = learned;
  }
  if (missed.length === EXPRESSIONS.length) {
    fail('표정이 잘 안 보였어요', '밝은 곳에서 조금 더 크게 지어 주세요.', retry);
    return;
  }
  await save({ baseline, scale });
  if (camera !== port) return;
  startTrying(
    '내 얼굴에 맞췄어요',
    missed.length
      ? `${missed.join(', ')} 표정은 잘 안 보여서 기본 기준으로 읽어요.`
      : `표정을 지어 보세요.${origin ? ' 표정 읽기도 켜 뒀어요.' : ''}`,
  );
}

/** 지금 기준으로 표정이 잘 읽히는지 본다. */
async function check(): Promise<void> {
  if (await openCamera(() => void check())) startTrying('표정을 지어 보세요', '읽은 표정이 여기에 나와요.');
}

// 이 페이지를 보고 있지 않으면 카메라를 끄고 처음 화면으로 돌아간다.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (camera) home();
    return;
  }
  // 이 탭을 열어 둔 채 다른 대화방에서 다시 올 수 있다.
  void readOrigin().then((next) => (origin = next));
});

zeta.addEventListener('click', (event) => {
  if (!origin) return;
  event.preventDefault();
  // 그사이 대화방 탭을 닫았으면 제타를 새로 연다.
  chrome.tabs.update(origin.tabId, { active: true }).catch(() => window.open(zeta.href));
});

home();
