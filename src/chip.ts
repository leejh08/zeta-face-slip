import { subject } from './korean';
import type { ReadingState } from './reading';
import THEME from './theme.css?inline';

const STYLE = `${THEME}
  :host { all: initial; display: block; padding-top: 6px; pointer-events: none; }
  div {
    display: flex; align-items: center; gap: 6px; box-sizing: border-box; width: fit-content; max-width: calc(100% - 16px); margin: 0 auto; padding: 6px 12px;
    border-radius: 999px; background: var(--button); color: var(--text);
    font: 500 14px/20px var(--font);
  }
  .idle { background: #2b2b2e; color: #a5a5aa; }
  .caught { background: var(--primary); }
  i { width: 6px; height: 6px; border-radius: 50%; background: #ff4d4f; animation: blink 1.2s ease-in-out infinite; }
  span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  i, button { flex-shrink: 0; }
  button {
    margin: -2px -6px -2px 2px; padding: 2px 8px; border: 0; border-radius: 999px;
    background: rgb(255 255 255 / 20%); color: inherit; font: inherit; font-size: 12px; cursor: pointer; pointer-events: auto;
  }
  button:hover { background: rgb(255 255 255 / 32%); }
  button:focus-visible { outline: 2px solid var(--text); outline-offset: 1px; }
  [hidden] { display: none; }
  @keyframes blink { 50% { opacity: 0.3; } }
  @media (prefers-reduced-motion: reduce) { i { animation: none; } }
`;

// 어떤 표정인지는 전송 전에 알려주지 않는다.
const VIEW: Record<ReadingState, { label: (who: string) => string; action: string }> = {
  idle: { label: (who) => `${who} 답할 때 당신의 표정을 지켜봐요`, action: '' },
  starting: { label: () => '카메라 켜는 중', action: '' },
  reading: { label: (who) => `${who} 지켜보는 중 · 답을 쓰면 멈춰요`, action: '' },
  caught: { label: () => '표정을 들켰어요', action: '빼기' },
  failed: { label: () => '카메라를 쓸 수 없어요', action: '확인' },
};

/** 제타 입력창 위에 자리를 차지하는 표시. 답장을 가리지 않는다. 모드가 켜져 있는 동안 항상 나온다. */
export class Chip {
  private readonly host = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly dot = document.createElement('i');
  private readonly label = document.createElement('span');
  private readonly action = document.createElement('button');
  private dock: HTMLElement | null = null;
  private state: ReadingState | null = null;

  constructor(onAction: () => void) {
    this.host.id = 'face-slip-chip';
    this.host.setAttribute('role', 'status');
    this.action.type = 'button';
    // 누를 때 입력창의 커서가 사라지지 않게 한다.
    this.action.addEventListener('mousedown', (event) => event.preventDefault());
    this.action.addEventListener('click', onAction);
    this.body.append(this.dot, this.label, this.action);
    const style = document.createElement('style');
    style.textContent = STYLE;
    this.host.attachShadow({ mode: 'open' }).append(style, this.body);
  }

  attach(dock: HTMLElement | null): void {
    this.dock = dock;
    this.update();
  }

  /** state가 null이면 숨긴다. cameraOn이면 빨간 점을 켠다. */
  render(state: ReadingState | null, cameraOn: boolean, name: string): void {
    this.state = state;
    this.dot.hidden = !cameraOn;
    if (state) {
      this.body.className = state;
      this.label.textContent = VIEW[state].label(subject(name));
      this.action.textContent = VIEW[state].action;
      this.action.hidden = !VIEW[state].action;
    }
    this.update();
  }

  private update(): void {
    if (!this.state || !this.dock) this.host.remove();
    else if (this.host.parentElement !== this.dock) this.dock.prepend(this.host);
  }
}
