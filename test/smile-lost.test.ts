import { describe, expect, it } from 'vitest';
import { SmileLostDetector } from '../src/smile-lost';

const STEP = 80;

/** [점수, 지속 시간(ms)] 구간을 80ms 간격으로 넣고, 포착된 시각을 돌려준다. */
function run(segments: [number | null, number][]): number[] {
  const detector = new SmileLostDetector();
  const caught: number[] = [];
  let now = 1000;
  for (const [score, duration] of segments) {
    for (const end = now + duration; now < end; now += STEP) {
      if (detector.push(now, score)) caught.push(now);
    }
  }
  return caught;
}

describe('SmileLostDetector', () => {
  it('웃다가 정색하면 한 번만 잡는다', () => {
    expect(run([[0, 1000], [2, 2000], [0, 5000]])).toHaveLength(1);
  });

  it('정색하는 중간값을 거쳐도 잡는다', () => {
    expect(run([[2, 2000], [0.6, 400], [0, 2000]])).toHaveLength(1);
  });

  it('웃다 정색하기를 세 번 하면 세 번 잡는다', () => {
    const once: [number, number][] = [[2, 2000], [0, 2000]];
    expect(run([...once, ...once, ...once])).toHaveLength(3);
  });

  it('계속 무표정이거나 계속 웃으면 잡지 않는다', () => {
    expect(run([[0, 10000]])).toEqual([]);
    expect(run([[2, 10000]])).toEqual([]);
  });

  it('한 프레임만 튄 웃음은 무시한다', () => {
    expect(run([[0, 1000], [2, STEP], [0, 3000]])).toEqual([]);
  });

  it('천천히 잦아드는 웃음은 잡지 않는다', () => {
    expect(run([[2, 2000], [0.9, 1000], [0.6, 1000], [0, 3000]])).toEqual([]);
  });

  it('잠깐 정색했다가 바로 다시 웃으면 잡지 않는다', () => {
    expect(run([[2, 2000], [0, 240], [2, 3000]])).toEqual([]);
  });

  it('웃다가 화면 밖으로 나간 것은 잡지 않는다', () => {
    expect(run([[2, 2000], [null, 2000], [0, 3000]])).toEqual([]);
  });

  it('얼굴을 잠깐 놓쳐도 이어서 본다', () => {
    expect(run([[2, 2000], [null, 160], [0, 2000]])).toHaveLength(1);
  });
});
