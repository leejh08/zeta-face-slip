import type { Slip } from './messages';

// 대사 뒤에, 상대의 말을 읽던 때의 표정만 적는다. 말과 표정이 다른지는 캐릭터가 판단한다.
// "말과 달리"라고 쓰면 "귀엽네"라고 하며 웃었을 때처럼 말과 표정이 같을 때 어색해진다.
export const NARRATIONS: Record<Slip, readonly string[]> = {
  'smile-lost': [
    '*그 말을 듣는 순간, 웃고 있던 표정이 눈에 띄게 굳었다.*',
    '*그 말을 듣는 순간, 얼굴에서 웃음기가 눈에 띄게 사라졌다.*',
    '*그 말을 듣는 순간, 올라가 있던 입꼬리가 눈에 띄게 내려갔다.*',
  ],
  surprise: [
    '*그 말을 듣는 순간, 놀란 듯 눈이 눈에 띄게 커졌다.*',
    '*그 말을 듣는 순간, 눈썹이 눈에 띄게 올라가며 놀란 표정이 됐다.*',
    '*그 말을 듣는 순간, 깜짝 놀란 기색이 얼굴에 그대로 드러났다.*',
  ],
  frown: [
    '*그 말을 듣는 순간, 미간이 눈에 띄게 찌푸려졌다.*',
    '*그 말을 듣는 순간, 눈썹 사이가 눈에 띄게 구겨졌다.*',
    '*그 말을 듣는 순간, 인상을 쓴 게 얼굴에 그대로 드러났다.*',
  ],
  smile: [
    '*그 말을 듣는 동안, 입꼬리가 눈에 띄게 올라가 있었다.*',
    '*그 말을 듣는 동안, 새어 나오는 웃음을 감추지 못했다.*',
    '*그 말을 듣는 동안, 얼굴에 웃음이 눈에 띄게 번졌다.*',
  ],
};

let last = '';

/** 바로 앞에서 쓴 문장은 피해서 고른다. */
export function attachNarration(text: string, slip: Slip): string {
  const choices = NARRATIONS[slip].filter((sentence) => sentence !== last);
  last = choices[Math.floor(Math.random() * choices.length)];
  return `${text.trimEnd()} ${last}`;
}
