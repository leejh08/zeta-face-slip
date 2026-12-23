import { scores, type Levels, type Profile } from './levels';
import type { Slip } from './messages';
import { SmileLostDetector } from './smile-lost';

/** 점수가 이보다 내려가야 표정이 끝난 것으로 보고, 다음 것을 새로 잡는다. */
const RELEASE = 0.6;

/** 점수가 1 이상으로 정해진 시간만큼 이어지면 한 번 알린다. */
class HoldDetector {
  private since: number | null = null;
  private fired = false;

  constructor(private readonly holdMs: number) {}

  push(now: number, score: number): boolean {
    if (score < RELEASE) this.fired = false;
    if (score < 1) {
      this.since = null;
      return false;
    }
    this.since ??= now;
    if (this.fired || now - this.since < this.holdMs) return false;
    this.fired = true;
    return true;
  }
}

/**
 * 답장이 다 나온 뒤에 웃음이 그친 것은 굳은 것이 아니라 다 웃은 것으로 본다.
 * 웃음이 빠지는 속도는 두 경우가 비슷해서, 언제 사라졌는지로 나눈다.
 */
export const settleSlip = (slip: Slip, replying: boolean): Slip => (slip === 'smile-lost' && !replying ? 'smile' : slip);

export class SlipDetector {
  private readonly smileLost = new SmileLostDetector();
  private readonly smile = new HoldDetector(600);
  private readonly surprise = new HoldDetector(320);
  // 글을 집중해서 읽을 때도 미간이 살짝 움직여서 더 오래 본다.
  private readonly frown = new HoldDetector(800);

  constructor(private readonly profile: Profile) {}

  /** 표정이 확정되는 순간에만 돌려준다. levels는 얼굴이 안 보이면 null. */
  push(now: number, levels: Levels | null): Slip | null {
    const score = levels ? scores(levels, this.profile) : { smile: 0, surprise: 0, frown: 0 };
    // 판정기마다 상태가 있으므로 결과와 상관없이 모두 넣는다.
    const smileLost = this.smileLost.push(now, levels && score.smile);
    const surprise = this.surprise.push(now, score.surprise);
    const frown = this.frown.push(now, score.frown);
    const smile = this.smile.push(now, score.smile);
    if (smileLost) return 'smile-lost';
    if (surprise) return 'surprise';
    if (frown) return 'frown';
    return smile ? 'smile' : null;
  }
}
