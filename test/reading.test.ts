import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CameraEvents } from '../src/camera';
import { DEFAULT_SCALE, type Profile } from '../src/levels';
import { READ_AFTER_REPLY_MS, Reading } from '../src/reading';

const PROFILE: Profile = {
  baseline: { smile: 0, browUp: 0, eyeWide: 0, browDown: 0, jawOpen: 0 },
  scale: DEFAULT_SCALE,
};

let opened: { on: CameraEvents; watch: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }[];
let reading: Reading;
const camera = () => opened.at(-1)!;

/** 메시지를 보내고 답장의 첫 글자가 나온 상태 */
function startReply(): void {
  reading.replyRequested();
  camera().on.ready();
  reading.replyStarted();
}

beforeEach(() => {
  vi.useFakeTimers();
  opened = [];
  reading = new Reading(
    (on) => {
      const next = { on, watch: vi.fn(), close: vi.fn() };
      opened.push(next);
      return next;
    },
    () => {},
  );
  reading.configure(true, PROFILE);
});
afterEach(() => vi.useRealTimers());

describe('Reading', () => {
  it('메시지를 보내면 카메라를 켜고, 첫 글자가 나온 뒤부터 표정을 본다', () => {
    expect(reading.state).toBe('idle');
    reading.replyRequested();
    expect(reading.state).toBe('starting');
    camera().on.ready();
    expect(reading.state).toBe('starting');
    expect(camera().watch).not.toHaveBeenCalled();
    reading.replyStarted();
    expect(reading.state).toBe('reading');
    expect(camera().watch).toHaveBeenCalledWith(PROFILE);
  });

  it('꺼져 있거나 무표정을 재지 않았으면 카메라를 켜지 않는다', () => {
    reading.configure(false, PROFILE);
    reading.replyRequested();
    expect(reading.state).toBeNull();
    reading.configure(true, null);
    reading.replyRequested();
    expect(opened).toHaveLength(0);
  });

  it('읽는 중에는 알리지 않고, 답을 쓰기 시작하면 카메라를 끄고 마지막 표정을 알린다', () => {
    startReply();
    camera().on.slip('surprise');
    camera().on.slip('frown');
    expect(reading.state).toBe('reading');
    expect(reading.takeSlip()).toBeNull();
    reading.typed();
    expect(camera().close).toHaveBeenCalled();
    expect(reading.state).toBe('caught');
    expect(reading.takeSlip()).toBe('frown');
    expect(reading.takeSlip()).toBeNull();
    expect(reading.state).toBe('idle');
  });

  it('답을 쓰지 않아도 답장이 끝나고 정해진 시간이 지나면 끈다', () => {
    startReply();
    reading.replyEnded();
    vi.advanceTimersByTime(READ_AFTER_REPLY_MS - 1);
    expect(reading.cameraOn).toBe(true);
    vi.advanceTimersByTime(1);
    expect(reading.cameraOn).toBe(false);
  });

  it('답장이 나오는 중에 사라진 웃음만 웃음이 사라진 것으로 본다', () => {
    startReply();
    camera().on.slip('smile-lost');
    reading.typed();
    expect(reading.takeSlip()).toBe('smile-lost');

    startReply();
    reading.replyEnded();
    camera().on.slip('smile-lost');
    reading.typed();
    expect(reading.takeSlip()).toBe('smile');
  });

  it('다른 탭에 가면 끄고, 돌아오면 이어서 읽는다', () => {
    startReply();
    camera().on.slip('surprise');
    reading.setVisible(false);
    expect(reading.cameraOn).toBe(false);
    reading.replyEnded();
    vi.advanceTimersByTime(READ_AFTER_REPLY_MS * 2);
    reading.setVisible(true);
    expect(opened).toHaveLength(2);
    expect(camera().watch).toHaveBeenCalledWith(PROFILE);
    vi.advanceTimersByTime(READ_AFTER_REPLY_MS);
    expect(reading.takeSlip()).toBe('surprise');
  });

  it('빼거나, 모드를 끄거나, 방을 옮기거나, 새로 보내면 잡은 표정을 버린다', () => {
    const drops = [
      () => reading.discard(),
      () => reading.configure(false, PROFILE),
      () => reading.leaveRoom(),
      () => reading.replyRequested(),
    ];
    for (const drop of drops) {
      reading.configure(true, PROFILE);
      startReply();
      camera().on.slip('surprise');
      reading.typed();
      expect(reading.state).toBe('caught');
      drop();
      reading.typed();
      expect(reading.takeSlip()).toBeNull();
    }
  });

  it('카메라를 못 쓰면 알리고, 확인하면 다음 답장에 다시 켠다', () => {
    reading.replyRequested();
    camera().on.failed();
    expect(reading.state).toBe('failed');
    expect(reading.cameraOn).toBe(false);
    reading.discard();
    expect(reading.state).toBe('idle');
    reading.replyRequested();
    expect(opened).toHaveLength(2);
  });

  it('답장을 읽는 중에 켜면 그 답장부터 본다', () => {
    reading.configure(false, PROFILE);
    reading.replyRequested();
    reading.replyStarted();
    reading.configure(true, PROFILE);
    expect(camera().watch).toHaveBeenCalledWith(PROFILE);
  });

  it('답장이 시작되지 않고 끝나면 바로 끈다', () => {
    reading.replyRequested();
    reading.replyEnded();
    expect(reading.cameraOn).toBe(false);
  });
});
