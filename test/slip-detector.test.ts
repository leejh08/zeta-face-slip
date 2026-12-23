import { describe, expect, it } from 'vitest';
import { DEFAULT_SCALE, learnScale, median, toLevels, type Levels, type Scale } from '../src/levels';
import type { Slip } from '../src/messages';
import { attachNarration, NARRATIONS } from '../src/narration';
import { SlipDetector } from '../src/slip-detector';

const STEP = 80;
const NEUTRAL: Levels = { smile: 0, browUp: 0, eyeWide: 0, browDown: 0, jawOpen: 0 };
const face = (change: Partial<Levels>): Levels => ({ ...NEUTRAL, ...change });
const SMILE = face({ smile: 0.8 });
const SURPRISE = face({ browUp: 0.6, eyeWide: 0.3, jawOpen: 0.3 });
const FROWN = face({ browDown: 0.6 });

function run(segments: [Levels | null, number][], baseline = NEUTRAL, scale: Scale = DEFAULT_SCALE): Slip[] {
  const detector = new SlipDetector({ baseline, scale });
  const caught: Slip[] = [];
  let now = 1000;
  for (const [levels, duration] of segments) {
    for (const end = now + duration; now < end; now += STEP) {
      const slip = detector.push(now, levels);
      if (slip) caught.push(slip);
    }
  }
  return caught;
}

describe('SlipDetector', () => {
  it('표정 네 가지를 구분한다', () => {
    expect(run([[NEUTRAL, 1000], [SMILE, 2000]])).toEqual(['smile']);
    expect(run([[NEUTRAL, 1000], [SURPRISE, 1000], [NEUTRAL, 1000]])).toEqual(['surprise']);
    expect(run([[NEUTRAL, 1000], [FROWN, 1500], [NEUTRAL, 1000]])).toEqual(['frown']);
    expect(run([[NEUTRAL, 1000], [SMILE, 2000], [NEUTRAL, 2000]])).toEqual(['smile', 'smile-lost']);
  });

  it('무표정과 얼굴이 없는 화면에서는 잡지 않는다', () => {
    expect(run([[NEUTRAL, 20_000]])).toEqual([]);
    expect(run([[null, 20_000]])).toEqual([]);
  });

  it('한 프레임만 튄 값은 무시한다', () => {
    for (const levels of [SMILE, SURPRISE, FROWN]) {
      expect(run([[NEUTRAL, 1000], [levels, STEP], [NEUTRAL, 2000]])).toEqual([]);
    }
  });

  it('크게 웃느라 눈썹과 입이 움직인 것은 웃음으로만 본다', () => {
    const bigLaugh = face({ smile: 0.8, browUp: 0.6, browDown: 0.6, jawOpen: 0.7 });
    expect(run([[bigLaugh, 3000]])).toEqual(['smile']);
  });

  it('같은 표정을 계속 짓고 있으면 한 번만 잡는다', () => {
    expect(run([[FROWN, 10_000]])).toEqual(['frown']);
  });

  it('평소 미간이 내려가 있는 사람은 그만큼 빼고 본다', () => {
    expect(run([[face({ browDown: 0.5 }), 5000]], face({ browDown: 0.5 }))).toEqual([]);
  });
});

describe('levels', () => {
  it('좌우 수치를 평균 내고, 없는 값은 0으로 본다', () => {
    expect(toLevels({ mouthSmileLeft: 0.4, mouthSmileRight: 0.8, jawOpen: 0.2 })).toEqual(
      face({ smile: expect.closeTo(0.6) as number, jawOpen: 0.2 }),
    );
  });

  it('무표정은 중앙값으로 정해서 잠깐 튄 값에 흔들리지 않는다', () => {
    expect(median([face({ smile: 0.1 }), face({ smile: 0.9 }), face({ smile: 0.1 })]).smile).toBe(0.1);
  });
});

describe('내 표정 등록', () => {
  const faint = face({ smile: 0.3 });
  const strong = face({ smile: 1 });

  it('표정이 옅은 사람은 기준을 낮춰서, 못 잡던 표정을 잡는다', () => {
    const segments: [Levels, number][] = [[NEUTRAL, 1000], [faint, 2000], [NEUTRAL, 2000]];
    expect(run(segments)).toEqual([]);
    const smile = learnScale('smile', Array(20).fill(faint), NEUTRAL)!;
    expect(run(segments, NEUTRAL, { ...DEFAULT_SCALE, smile })).toEqual(['smile', 'smile-lost']);
  });

  it('등록할 때 크게 지어도 기준이 끝없이 높아지지 않는다', () => {
    expect(learnScale('smile', Array(20).fill(strong), NEUTRAL)).toBeCloseTo(1.5);
    expect(learnScale('frown', Array(20).fill(face({ browDown: 0.9 })), NEUTRAL)).toBe(2);
  });

  it('무표정과 구분되지 않거나 얼굴이 안 보였으면 등록하지 않는다', () => {
    expect(learnScale('frown', Array(20).fill(NEUTRAL), NEUTRAL)).toBeNull();
    expect(learnScale('frown', [], NEUTRAL)).toBeNull();
  });
});

describe('attachNarration', () => {
  it('대사 뒤에 붙이고 같은 문장을 연달아 쓰지 않는다', () => {
    let previous = '';
    for (let i = 0; i < 50; i++) {
      const text = attachNarration('괜찮아. ', 'frown');
      const sentence = text.slice('괜찮아. '.length);
      expect(text.startsWith('괜찮아. *')).toBe(true);
      expect(NARRATIONS.frown).toContain(sentence);
      expect(sentence).not.toBe(previous);
      previous = sentence;
    }
  });
});
