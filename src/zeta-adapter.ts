import type { Room } from './messages';

// 제타 화면의 구조를 아는 코드는 이 파일에만 둔다.
// 채팅은 frame.pingpong.ai, 대화방 메뉴는 바깥의 zeta-ai.io에 있다.

const INPUT = 'textarea[name="message"]';
const SEND = '[data-testid="chat-send-button"], button[aria-label="Send"]';
const ROW = '[role="log"] [data-key]';
const USER_BUBBLE = '.bg-bubble-user';
/** 대화 아래에 붙어 있는 입력창 영역. 여기에 넣은 것의 높이만큼 대화가 위로 밀린다. */
const DOCK = '[data-testid="chat-bottom-dock"]:has([data-testid="composer-input-box"])';
const ROOM_NAME = '[data-testid="chat-header-profile"] span';
const MENU_ROW = 'button[data-testid^="scene-menu-item-"]';

const findInput = () => document.querySelector<HTMLTextAreaElement>(INPUT);
const findSend = () => document.querySelector<HTMLButtonElement>(SEND);

/** 화면의 요소나 글자가 바뀔 때마다 부른다. */
export function watchPage(onChange: () => void): void {
  new MutationObserver(onChange).observe(document, { childList: true, subtree: true, characterData: true });
}

/** 지금 들어와 있는 대화방. 이름이 아직 안 나왔으면 null이고, 같은 방에서 이름만 잠깐 사라지면 before를 그대로 쓴다. */
export function findRoom(before: Room | null): Room | null {
  const id = location.pathname.match(/\/rooms\/([^/]+)/)?.[1];
  if (!id) return null;
  const name = document.querySelector(ROOM_NAME)?.textContent?.trim();
  if (name) return { id, name };
  return before?.id === id ? before : null;
}

/** 입력창 영역이 생기거나 사라질 때 부른다. */
export function watchDock(onChange: (dock: HTMLElement | null) => void): void {
  let current: HTMLElement | null = null;
  const check = () => {
    const found = document.querySelector<HTMLElement>(DOCK);
    if (found === current) return;
    current = found;
    onChange(found);
  };
  watchPage(check);
  check();
}

/** 글자가 직접 들어 있는 span. "선택지 / 사용 안 함" 같은 항목에는 이름과 값, 두 개가 있다. */
const textSpans = (row: Element) => [...row.querySelectorAll('span')].filter((span) => span.childElementCount === 0);

/** 대화방 메뉴에서 켜고 끄는 항목 가운데 마지막 것. 메뉴가 닫혀 있으면 없다. */
export const findMenuRow = () =>
  [...document.querySelectorAll<HTMLButtonElement>(MENU_ROW)].filter((row) => textSpans(row).length === 2).at(-1);

export type MenuRow = { element: HTMLButtonElement; set: (label: string, value: string) => void };

/** 제타의 메뉴 항목을 복제해서 모양이 같은 항목을 만든다. */
export function createMenuRow(source: HTMLButtonElement, id: string, onClick: () => void): MenuRow {
  const element = source.cloneNode(true) as HTMLButtonElement;
  for (const name of element.getAttributeNames()) if (name.startsWith('data-')) element.removeAttribute(name);
  element.id = id;
  element.disabled = false;
  element.addEventListener('click', onClick);
  const spans = textSpans(element);
  return {
    element,
    set: (label, value) => {
      for (const [i, text] of [label, value].entries()) if (spans[i].textContent !== text) spans[i].textContent = text;
    },
  };
}

function lastReplyText(): string {
  const last = [...document.querySelectorAll<HTMLElement>(ROW)].at(-1);
  if (!last || last.querySelector(USER_BUBBLE)) return '';
  return last.textContent ?? '';
}

/**
 * 답장을 만드는 동안 제타는 전송 버튼을 끈다.
 * 버튼이 꺼지면 wait, 그 뒤 마지막 답장의 글자가 처음 바뀌면 start, 버튼이 다시 켜지면 end다.
 * 답장이 시작되지 않고 끝나면 start 없이 end만 온다.
 */
export function watchReplies(on: { wait: () => void; start: () => void; end: () => void }): void {
  // 화면을 여는 동안에도 버튼이 꺼져 있을 수 있어서, 켜진 버튼을 한 번 본 뒤부터 센다.
  let phase: 'unknown' | 'idle' | 'waiting' | 'replying' = 'unknown';
  let before = '';

  const check = () => {
    const send = findSend();
    if (!send || !send.disabled) {
      const busy = phase === 'waiting' || phase === 'replying';
      phase = send ? 'idle' : 'unknown';
      if (busy) on.end();
    } else if (phase === 'idle') {
      phase = 'waiting';
      before = lastReplyText();
      on.wait();
    } else if (phase === 'waiting') {
      const now = lastReplyText();
      if (now && now !== before) {
        phase = 'replying';
        on.start();
      }
    }
  };

  new MutationObserver(check).observe(document, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['disabled'],
  });
}

/** 유저가 직접 입력할 때만 부른다. 익스텐션이 넣은 글은 세지 않는다. */
export function watchTyping(onType: () => void): void {
  document.addEventListener(
    'input',
    (event) => {
      if (event.isTrusted && event.target instanceof Element && event.target.matches(INPUT)) onType();
    },
    true,
  );
}

function setInputValue(input: HTMLTextAreaElement, value: string): void {
  // React가 바뀐 값을 알아차리도록 원래 setter로 넣고 input 이벤트를 보낸다.
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * 유저가 전송하는 순간을 잡아 메시지를 바꾼 뒤 그대로 전송한다.
 * rewrite가 null을 돌려주면 건드리지 않는다.
 */
export function interceptSend(rewrite: (text: string) => string | null): void {
  let resending = false;

  const handle = (event: Event) => {
    if (resending) return;
    const input = findInput();
    const send = findSend();
    if (!input || !send || send.disabled || !input.value.trim()) return;

    const next = rewrite(input.value);
    if (next === null || (input.maxLength > 0 && next.length > input.maxLength)) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    setInputValue(input, next);
    // React가 바뀐 값으로 다시 그린 다음 전송한다.
    setTimeout(() => {
      resending = true;
      try {
        send.click();
      } finally {
        resending = false;
      }
    });
  };

  window.addEventListener(
    'click',
    (event) => {
      if (event.target instanceof Element && event.target.closest(SEND)) handle(event);
    },
    true,
  );
  window.addEventListener(
    'keydown',
    (event) => {
      const isSend = event.key === 'Enter' && !event.shiftKey && !event.isComposing;
      if (isSend && event.target instanceof Element && event.target.matches(INPUT)) handle(event);
    },
    true,
  );
}
