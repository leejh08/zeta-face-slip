// 채팅 iframe에서 동작한다. 제타 화면에서 일어난 일을 Reading에 전하고, 그 상태를 화면에 보여 준다.
import { openCamera } from './camera';
import { Chip } from './chip';
import { Invite } from './invite';
import { readChoice, readStored, saveChoice, toProfile, type Request, type Room } from './messages';
import { attachNarration } from './narration';
import { Reading } from './reading';
import { interceptSend, watchDock, watchReplies, watchTyping } from './zeta-adapter';

const chip = new Chip(onChipAction);
const invite = new Invite(onChoose);
const reading = new Reading(openCamera, render);
/** 바깥 페이지가 알려 준 대화방 */
let room: Room | null = null;
/** 이 방에서 표정을 보여줄지 아직 고르지 않았다. */
let undecided = false;
/** 무표정을 재 두었다. */
let calibrated = false;

const ask = (request: Request) => void chrome.runtime.sendMessage(request);

function render(): void {
  chip.render(reading.state, reading.cameraOn, room?.name ?? '');
  invite.render(undecided && room ? room.name : null);
}

function onChipAction(): void {
  if (reading.state === 'failed') ask({ type: 'open-setup', room });
  reading.discard();
}

function onChoose(show: boolean): void {
  if (!room) return;
  // 무표정을 재야 쓸 수 있다. 재고 나면 설정 페이지가 이 방의 모드를 켠다.
  if (show && !calibrated) ask({ type: 'open-setup', room });
  else void saveChoice(room.id, show);
}

async function applyStored(): Promise<void> {
  const id = room?.id;
  const [stored, choice] = await Promise.all([readStored(), id ? readChoice(id) : undefined]);
  if (room?.id !== id) return;
  const profile = toProfile(stored);
  calibrated = profile !== null;
  undecided = id !== undefined && choice === undefined;
  reading.configure(choice ?? false, profile);
}
chrome.storage.onChanged.addListener(() => void applyStored());

chrome.runtime.onMessage.addListener((request: Request) => {
  if (request.type !== 'room') return;
  const moved = request.room?.id !== room?.id;
  room = request.room;
  if (moved) {
    undecided = false;
    reading.leaveRoom();
    void applyStored();
  }
  render();
});
ask({ type: 'ask-room' });

watchDock((dock) => {
  chip.attach(dock);
  invite.attach(dock);
});

watchReplies({
  wait: () => reading.replyRequested(),
  start: () => reading.replyStarted(),
  end: () => reading.replyEnded(),
});
watchTyping(() => reading.typed());

document.addEventListener('visibilitychange', () => reading.setVisible(!document.hidden));
reading.setVisible(!document.hidden);

interceptSend((text) => {
  // 고르지 않고 대화를 시작하면 보여주지 않는 것으로 본다.
  if (undecided) onChoose(false);
  const slip = reading.takeSlip();
  return slip && attachNarration(text, slip);
});
