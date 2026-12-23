import { subject } from './korean';
import THEME from './theme.css?inline';

// 색, 모서리, 글자 크기는 2026-12-24 제타 채팅 화면의 스타일에서 가져왔다.
// 카드 gray-sub1, 버튼 primary-400과 gray-800, 마우스를 올리면 흰색 8%, 누르면 16%.
const STYLE = `${THEME}
  :host { all: initial; display: block; padding: 8px 8px 0; }
  section {
    box-sizing: border-box; max-width: 400px; margin: 0 auto; padding: 16px;
    border: 1px solid rgb(255 255 255 / 5%); border-radius: 16px; background: #212122; color: var(--text);
    font: 400 14px/20px var(--font); word-break: keep-all;
  }
  h2 { margin: 0; font-size: 16px; font-weight: 600; line-height: 22px; }
  p { margin: 4px 0 0; white-space: pre-line; color: rgb(255 255 255 / 50%); }
  div { display: flex; gap: 8px; margin-top: 16px; }
  button {
    flex: 1; height: 40px; border: 0; border-radius: 8px; background: var(--button); color: var(--text);
    font: inherit; font-weight: 600; cursor: pointer;
  }
  button:first-child { background: var(--primary); }
  button:hover { background-image: linear-gradient(rgb(255 255 255 / 8%) 0 100%); }
  button:active { background-image: linear-gradient(rgb(255 255 255 / 16%) 0 100%); }
  button:focus-visible { outline: 2px solid #a799ff; outline-offset: 2px; }
`;

/** 대화방에 처음 들어왔을 때, 표정을 보여줄지 입력창 위에서 묻는 카드. */
export class Invite {
  private readonly host = document.createElement('div');
  private readonly title = document.createElement('h2');
  private dock: HTMLElement | null = null;
  private name: string | null = null;

  constructor(onChoose: (show: boolean) => void) {
    this.host.id = 'face-slip-invite';
    const text = document.createElement('p');
    text.textContent = '답장을 읽는 동안에만 카메라가 켜져요.\n영상은 저장하거나 보내지 않아요.';
    const buttons = document.createElement('div');
    for (const [label, show] of [['보여주기', true], ['숨기기', false]] as const) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', () => onChoose(show));
      buttons.append(button);
    }
    const card = document.createElement('section');
    card.append(this.title, text, buttons);
    const style = document.createElement('style');
    style.textContent = STYLE;
    this.host.attachShadow({ mode: 'open' }).append(style, card);
  }

  attach(dock: HTMLElement | null): void {
    this.dock = dock;
    this.render(this.name);
  }

  /** name은 묻고 있는 캐릭터의 이름. null이면 숨긴다. */
  render(name: string | null): void {
    this.name = name;
    if (!name || !this.dock) {
      this.host.remove();
      return;
    }
    this.title.textContent = `${subject(name)} 당신의 표정을 보고 싶어 해요`;
    if (this.host.parentElement !== this.dock) this.dock.prepend(this.host);
  }
}
