import type { Camera, CameraEvents } from './camera';
import type { Profile } from './levels';
import type { Slip } from './messages';
import { settleSlip } from './slip-detector';

/** 답장이 다 나온 뒤에 읽는 시간. 이만큼 지나면 카메라를 끈다. */
export const READ_AFTER_REPLY_MS = 15_000;

/** 화면에 보여줄 상태 */
export type ReadingState = 'idle' | 'starting' | 'reading' | 'caught' | 'failed';

/**
 * 답장 하나를 읽는 흐름. 언제 카메라를 켜고 끄는지, 어떤 표정을 다음 메시지에 붙일지 정한다.
 * 제타 화면과 크롬 API는 모르고, 바깥에서 일어난 일을 메서드로 전해 받는다.
 */
export class Reading {
  private enabled = false;
  private profile: Profile | null = null;
  private visible = true;
  /** 지금 읽는 답장. 메시지를 보낸 순간부터 다 읽을 때까지. */
  private reply: { replying: boolean; started: boolean } | null = null;
  /** 이 답장에서 마지막으로 지은 표정. 메시지 하나에 하나만 붙인다. */
  private slip: Slip | null = null;
  private camera: Camera | null = null;
  private cameraReady = false;
  private failed = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly openCamera: (on: CameraEvents) => Camera,
    private readonly onChange: () => void,
  ) {}

  get cameraOn(): boolean {
    return this.camera !== null;
  }

  /** 모드가 꺼져 있으면 null */
  get state(): ReadingState | null {
    if (!this.enabled) return null;
    if (this.failed) return 'failed';
    // 읽는 중에 알리면 그걸 보고 표정이 바뀌므로, 다 읽은 뒤에 알린다.
    if (this.slip && !this.reply) return 'caught';
    if (!this.camera) return 'idle';
    return this.cameraReady && this.reply?.started ? 'reading' : 'starting';
  }

  /** 모드나 표정 기준이 바뀌었다. 답장을 읽는 중에 켜면 그 답장부터 본다. */
  configure(enabled: boolean, profile: Profile | null): void {
    this.enabled = enabled;
    this.profile = profile;
    if (enabled) {
      this.open();
    } else {
      this.forget();
      this.close();
    }
    this.onChange();
  }

  /** 다른 대화방으로 옮겼다. 앞 방에서 지은 표정을 다른 방에 붙이지 않는다. */
  leaveRoom(): void {
    this.enabled = false;
    this.discard();
  }

  /** 메시지를 보냈다. 답장이 오기 전에 카메라를 준비하고, 표정은 첫 글자가 나온 뒤부터 본다. */
  replyRequested(): void {
    clearTimeout(this.timer);
    this.close();
    this.forget();
    this.reply = { replying: true, started: false };
    this.open();
    this.onChange();
  }

  replyStarted(): void {
    if (!this.reply) return;
    this.reply.started = true;
    if (this.profile) this.camera?.watch(this.profile);
    this.onChange();
  }

  replyEnded(): void {
    if (!this.reply) return;
    this.reply.replying = false;
    if (!this.reply.started) this.finish();
    else this.finishLater();
  }

  /** 답을 쓰기 시작했으면 더는 답장을 읽는 표정이 아니다. */
  typed(): void {
    if (this.reply) this.finish();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (visible) {
      this.open();
      this.finishLater();
    } else {
      clearTimeout(this.timer);
      this.close();
    }
    this.onChange();
  }

  /** 잡은 표정이나 카메라 오류를 버리고 다음 답장을 기다린다. */
  discard(): void {
    this.forget();
    this.finish();
  }

  /** 다음 메시지에 붙일 표정을 꺼낸다. 아직 알리지 않은 표정은 뺄 기회가 없었으므로 주지 않는다. */
  takeSlip(): Slip | null {
    if (!this.slip || this.reply) return null;
    const slip = this.slip;
    this.slip = null;
    this.onChange();
    return slip;
  }

  private open(): void {
    if (!this.enabled || !this.profile || !this.reply || !this.visible || this.camera) return;
    this.cameraReady = false;
    this.camera = this.openCamera({
      ready: () => {
        this.cameraReady = true;
        this.onChange();
      },
      slip: (slip) => {
        this.slip = settleSlip(slip, this.reply?.replying ?? false);
        this.onChange();
      },
      failed: () => {
        this.failed = true;
        this.finish();
      },
      taken: () => this.finish(),
    });
    if (this.reply.started) this.camera.watch(this.profile);
  }

  private close(): void {
    this.camera?.close();
    this.camera = null;
  }

  private forget(): void {
    this.slip = null;
    this.failed = false;
  }

  /** 이 답장을 그만 읽고 카메라를 끈다. 이미 잡은 표정은 남겨 둔다. */
  private finish(): void {
    clearTimeout(this.timer);
    this.reply = null;
    this.close();
    this.onChange();
  }

  private finishLater(): void {
    clearTimeout(this.timer);
    if (this.visible && this.reply && !this.reply.replying) {
      this.timer = setTimeout(() => this.finish(), READ_AFTER_REPLY_MS);
    }
  }
}
