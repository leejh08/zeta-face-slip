// record-face.mjs로 모은 기록을 실제 판정 코드에 넣어, 표정별로 몇 번 맞는지 센다.
// 내 표정 등록의 효과는 두 번을 등록에 쓰고 나머지로만 센다. 등록에 쓸 두 번을 바꿔 가며 모두 해 본다.
// 사용: node scripts/evaluate-face.mjs 기록.json [표정 세기 배율]
// 배율은 표정이 옅거나 짙은 사람을 흉내 낸다. 0.5면 무표정과의 차이가 절반이다.
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const { samples, baseline } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const strength = Number(process.argv[3] ?? 1);
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { SlipDetector, settleSlip } = await server.ssrLoadModule('/src/slip-detector.ts');
const { toLevels, learnScale, DEFAULT_SCALE } = await server.ssrLoadModule('/src/levels.ts');

const EXPRESSIONS = ['smile', 'surprise', 'frown'];
const HIT = { smile: 'smile-lost', surprise: 'surprise', frown: 'frown' };

// 안내 하나(표정과 그다음 무표정)를 답장 하나로 본다.
const rounds = [];
for (const s of samples) {
  if (s.label === 'prepare') continue;
  if (s.label !== 'rest' && s.label !== rounds.at(-1)?.label) rounds.push({ label: s.label, rep: s.rep, samples: [] });
  const levels = s.shapes && toLevels(s.shapes);
  if (levels) for (const key of Object.keys(levels)) levels[key] = baseline[key] + (levels[key] - baseline[key]) * strength;
  rounds.at(-1)?.samples.push({ t: s.t, label: s.label, levels });
}

/** 실제로 쓸 때처럼, 끝까지 보고 마지막 표정을 쓴다. */
function read(round, scale, replying = true) {
  const detector = new SlipDetector({ baseline, scale });
  let caught = '없음';
  for (const { t, levels } of round.samples) {
    const slip = detector.push(t, levels);
    if (slip) caught = settleSlip(slip, replying);
  }
  return caught;
}

/** 설정 페이지의 등록과 똑같이, 안내가 나오고 0.9초 뒤부터의 값으로 기준을 정한다. */
function register(reps) {
  const scale = { ...DEFAULT_SCALE };
  for (const key of EXPRESSIONS) {
    const used = rounds
      .filter((r) => r.label === key && reps.includes(r.rep))
      .flatMap((r) => r.samples.filter((s) => s.label === key && s.levels && s.t - r.samples[0].t > 900).map((s) => s.levels));
    scale[key] = learnScale(key, used, baseline) ?? 1;
  }
  return scale;
}

console.log('기본 기준');
for (const name of [...EXPRESSIONS, 'reading']) {
  console.log(' ', name.padEnd(9), rounds.filter((r) => r.label === name).map((r) => read(r, DEFAULT_SCALE)).join(', '));
}

console.log('  smile을 답장이 다 나온 뒤에 지었다면', rounds.filter((r) => r.label === 'smile').map((r) => read(r, DEFAULT_SCALE, false)).join(', '));

const total = Object.fromEntries(EXPRESSIONS.map((k) => [k, { before: 0, after: 0, count: 0 }]));
let readingBefore = 0;
let readingAfter = 0;
let splits = 0;
for (let a = 0; a < 10; a++) {
  for (let b = a + 1; b < 10; b++) {
    const scale = register([a, b]);
    splits++;
    for (const r of rounds) {
      if (r.label === 'reading') {
        // 뒤쪽은 실제로 얼굴을 크게 움직인 구간이라 앞 20초만 본다.
        const calm = { samples: r.samples.filter((s) => s.t - r.samples[0].t < 20_000) };
        readingBefore += read(calm, DEFAULT_SCALE) !== '없음';
        readingAfter += read(calm, scale) !== '없음';
      } else if (r.rep !== a && r.rep !== b) {
        total[r.label].count++;
        total[r.label].before += read(r, DEFAULT_SCALE) === HIT[r.label];
        total[r.label].after += read(r, scale) === HIT[r.label];
      }
    }
  }
}
const percent = (n, d) => `${Math.round((n / d) * 100)}%`;
console.log(`\n표정 세기 ${strength}배, 등록에 쓰지 않은 표정만 센 정확도`);
for (const key of EXPRESSIONS) {
  const { before, after, count } = total[key];
  console.log(' ', key.padEnd(9), `등록 전 ${percent(before, count)} -> 등록 후 ${percent(after, count)}`);
}
console.log('  가만히 읽는 20초를 잘못 잡은 비율', `등록 전 ${percent(readingBefore, splits)} -> 등록 후 ${percent(readingAfter, splits)}`);
await server.close();
