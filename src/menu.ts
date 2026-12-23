// 바깥 페이지에서 동작한다. 제타 대화방 메뉴(≡)에 표정 읽기를 넣고, 어느 방인지 채팅 화면에 알려 준다.
import { readChoice, readStored, saveChoice, type Request, type Room } from './messages';
import { createMenuRow, findMenuRow, findRoom, watchPage, type MenuRow } from './zeta-adapter';

let room: Room | null = null;
let ready = false;
let on = false;
let mode: MenuRow | null = null;
let register: MenuRow | null = null;
/** 켰던 모드를 끄면, 잘 안 잡혀서 끈 것인지 물어본다. 메뉴를 닫으면 사라진다. */
let asking = false;

const send = (request: Request) => void chrome.runtime.sendMessage(request);
const openSetup = () => send({ type: 'open-setup', room });

function toggle(): void {
  if (!room) return;
  // 무표정을 재야 쓸 수 있다. 재고 나면 설정 페이지가 이 방의 모드를 켠다.
  if (!ready) return openSetup();
  asking = on;
  void saveChoice(room.id, !on);
}

function render(): void {
  if (!mode?.element.isConnected) {
    const neighbor = findMenuRow();
    if (!neighbor) return;
    if (mode) asking = false;
    mode = createMenuRow(neighbor, 'face-slip-mode', toggle);
    register = createMenuRow(neighbor, 'face-slip-register', openSetup);
    neighbor.after(mode.element, register.element);
  }
  mode.set('표정 읽기', on ? '사용 중' : '사용 안 함');
  register?.set('표정이 잘 안 잡히나요?', '내 표정 등록');
  if (register) register.element.hidden = !asking;
}

async function refresh(): Promise<void> {
  const id = room?.id;
  const [stored, choice] = await Promise.all([readStored(), id ? readChoice(id) : undefined]);
  if (room?.id !== id) return;
  ready = stored.baseline !== undefined;
  on = choice ?? false;
  render();
}

function checkRoom(): void {
  const next = findRoom(room);
  if (next?.id === room?.id && next?.name === room?.name) return;
  room = next;
  send({ type: 'room', room });
  void refresh();
}

chrome.runtime.onMessage.addListener((request: Request) => {
  if (request.type === 'ask-room') send({ type: 'room', room });
});
chrome.storage.onChanged.addListener(() => void refresh());
void refresh();
watchPage(() => {
  checkRoom();
  render();
});
