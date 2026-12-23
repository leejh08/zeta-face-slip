/** MediaPipe가 주는 blendshape 이름과 점수 */
export type Shapes = Record<string, number>;

export type Levels = { smile: number; browUp: number; eyeWide: number; browDown: number; jawOpen: number };

/** 표정마다 필요한 세기. 1이 기본이고, 내 표정을 등록하면 얼굴에 맞게 바뀐다. */
export type Scale = { smile: number; surprise: number; frown: number };
export type Expression = keyof Scale;

/** 한 사람의 기준. 무표정과 표정별 세기. */
export type Profile = { baseline: Levels; scale: Scale };

export const DEFAULT_SCALE: Scale = { smile: 1, surprise: 1, frown: 1 };

export function toLevels(shapes: Shapes): Levels {
  const both = (name: string) => ((shapes[`${name}Left`] ?? 0) + (shapes[`${name}Right`] ?? 0)) / 2;
  return {
    smile: both('mouthSmile'),
    browUp: shapes.browInnerUp ?? 0,
    eyeWide: both('eyeWide'),
    browDown: both('browDown'),
    jawOpen: shapes.jawOpen ?? 0,
  };
}

const KEYS = ['smile', 'browUp', 'eyeWide', 'browDown', 'jawOpen'] as const;

const build = (value: (key: keyof Levels) => number) =>
  Object.fromEntries(KEYS.map((key) => [key, value(key)])) as Levels;

const subtract = (levels: Levels, baseline: Levels) => build((key) => levels[key] - baseline[key]);

const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

export const median = (samples: Levels[]) => build((key) => middle(samples.map((s) => s[key])));

/** 무표정과의 차이로 구한 표정별 세기. 1이면 기본 기준에 닿는다. */
function strengths(change: Levels): Scale {
  // 2026-12-24 한 사람의 얼굴로 표정마다 10번씩 재서 정했다.
  // 찡그려도 browDown은 0.05쯤만 오르지만 눈썹 안쪽이 함께 내려가서, 둘의 차이로 본다.
  return {
    smile: change.smile / 0.4,
    surprise: (change.browUp + change.eyeWide + change.jawOpen / 2) / 0.3,
    frown: (change.browDown - change.browUp) / 0.09,
  };
}

/** 1 이상이면 그 표정을 짓고 있다고 본다. */
export function scores(levels: Levels, { baseline, scale }: Profile): Scale {
  const strength = strengths(subtract(levels, baseline));
  const smile = strength.smile / scale.smile;
  // 크게 웃으면 눈썹과 입도 같이 움직이므로, 웃는 동안에는 다른 표정으로 보지 않는다.
  const calm = smile < 0.75;
  return {
    smile,
    surprise: calm ? strength.surprise / scale.surprise : 0,
    frown: calm ? strength.frown / scale.frown : 0,
  };
}

/** 이보다 낮추면 가만히 글을 읽는 얼굴도 표정으로 잡힌다. */
const LOWEST: Scale = { smile: 0.5, surprise: 0.6, frown: 0.9 };
/** 등록할 때는 평소보다 크게 짓기 쉬워서, 너무 높아지지 않게 막는다. */
const HIGHEST = 2;

/** 등록한 표정에서 필요한 세기를 정한다. 무표정과 구분되지 않으면 null. */
export function learnScale(expression: Expression, samples: Levels[], baseline: Levels): number | null {
  if (samples.length === 0) return null;
  const strength = middle(samples.map((s) => strengths(subtract(s, baseline))[expression]));
  if (strength < LOWEST[expression]) return null;
  return Math.min(HIGHEST, Math.max(LOWEST[expression], strength * 0.6));
}
