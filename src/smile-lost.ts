// 웃음 점수 기준. 2026-12-24 측정: 무표정 0.0, 웃음 1.7~2.2.
const SMILING = 1;
const GONE = 0.375;
/** 이만큼 웃고 있어야 웃음으로 본다. 한두 번 튀는 값을 거른다. */
const HOLD_MS = 400;
/** 웃음이 이 시간 안에 사라져야 한다. 천천히 잦아드는 웃음은 세지 않는다. */
const FALL_MS = 1200;
/** 사라진 채로 이만큼 있어야 한다. */
const STAY_MS = 500;
/** 얼굴을 이보다 오래 놓치면 처음부터 다시 본다. */
const FACE_LOST_MS = 500;

/** 웃던 얼굴에서 웃음이 갑자기 사라지는 순간을 찾는다. */
export class SmileLostDetector {
  private smilingSince: number | null = null;
  private smiled = false;
  private lastSmile = 0;
  private goneSince: number | null = null;
  private lastFace = 0;

  /** 웃음이 사라졌다고 확정되는 순간에만 true. score는 얼굴이 안 보이면 null. */
  push(now: number, score: number | null): boolean {
    if (score === null) {
      if (now - this.lastFace > FACE_LOST_MS) this.reset();
      return false;
    }
    this.lastFace = now;

    if (score >= SMILING) {
      this.smilingSince ??= now;
      this.smiled ||= now - this.smilingSince >= HOLD_MS;
      this.lastSmile = now;
      this.goneSince = null;
      return false;
    }

    this.smilingSince = null;
    if (!this.smiled) return false;

    if (score > GONE) this.goneSince = null;
    else this.goneSince ??= now;

    if ((this.goneSince ?? now) - this.lastSmile > FALL_MS) {
      this.reset();
      return false;
    }
    if (this.goneSince !== null && now - this.goneSince >= STAY_MS) {
      this.reset();
      return true;
    }
    return false;
  }

  private reset(): void {
    this.smilingSince = null;
    this.smiled = false;
    this.goneSince = null;
  }
}
