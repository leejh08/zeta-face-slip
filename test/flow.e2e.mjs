// 제타를 흉내 낸 채팅 화면에서, 카메라가 켜지고 꺼지는 때와 포착부터 문장 붙이기까지 확인한다.
// 사용: FACE_VIDEO=/경로/얼굴.mjpeg npm run test:e2e
import assert from 'node:assert/strict';
import { cameraOn, launch, saveNeutral, sleep } from './browser.mjs';

const IDLE = '유나은이 답할 때 당신의 표정을 지켜봐요';
const READING = '유나은이 지켜보는 중 · 답을 쓰면 멈춰요';
const CAUGHT = '표정을 들켰어요';

const CHAT = `<!doctype html><meta charset="utf-8"><body>
<div role="log"><div data-key="first">안녕</div></div>
<div data-testid="chat-bottom-dock" style="position:fixed;bottom:0"><div data-testid="composer-input-box" style="height:60px">
  <textarea name="message"></textarea><button data-testid="chat-send-button">보내기</button>
</div></div>
<script>
  const send = document.querySelector('button');
  const input = document.querySelector('textarea');
  window.sent = [];
  send.onclick = () => { window.sent.push(input.value); input.value = ''; };
  // 제타처럼 전송 버튼이 먼저 꺼지고, 2초쯤 뒤에 글자가 나오기 시작한다.
  window.reply = (ms) => {
    send.disabled = true;
    const row = document.createElement('div');
    row.dataset.key = 'reply';
    document.querySelector('[role=log]').append(row);
    let typing;
    setTimeout(() => { typing = setInterval(() => { row.textContent += '글자 '; }, 200); }, 2000);
    setTimeout(() => { clearInterval(typing); send.disabled = false; }, 2000 + ms);
  };
</script>`;

// 제타 대화방의 이름과 메뉴 구조만 옮긴 바깥 화면. 채팅은 iframe 안에 있다.
const ROOM = `<!doctype html><meta charset="utf-8"><body>
<button data-testid="chat-header-profile"><span>유나은</span></button><button id="open">메뉴</button>
<iframe title="scene" src="https://frame.pingpong.ai/v2/index.html" style="width:100%;height:400px"></iframe>
<script>
  const row = (id, label, value) =>
    '<button type="button" data-testid="scene-menu-item-' + id + '" class="row"><span>' + label + '</span><span><span>' + value + '</span></span></button>';
  document.querySelector('#open').onclick = () => {
    const old = document.querySelector('[role=dialog]');
    if (old) return old.remove();
    const menu = document.createElement('div');
    menu.setAttribute('role', 'dialog');
    menu.innerHTML = '<div><button data-testid="scene-menu-item-캡처"><span>대화 캡처</span></button>' + row('선택지', '선택지', '사용 안 함') + '</div>';
    document.body.append(menu);
  };
</script>`;

const { browser, options } = await launch();
try {
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', (r) => r.respond({ contentType: 'text/html', body: r.url().includes('frame.pingpong.ai') ? CHAT : ROOM }));
  await page.goto('https://zeta-ai.io/ko/rooms/first');
  const chat = await (await page.waitForSelector('iframe[title="scene"]')).contentFrame();
  await page.bringToFront();
  // 표시가 없으면 null
  const chip = () => chat.evaluate(() => document.querySelector('#face-slip-chip')?.shadowRoot.querySelector('span').textContent ?? null);
  const waitChip = (text, timeout = 15_000) =>
    chat.waitForFunction(
      (t) => (document.querySelector('#face-slip-chip')?.shadowRoot.querySelector('span').textContent ?? null) === t,
      { timeout, polling: 50 },
      text,
    );
  const clickChip = () => chat.evaluate(() => document.querySelector('#face-slip-chip').shadowRoot.querySelector('button').click());
  const choice = (room) => options.evaluate(async (key) => (await chrome.storage.local.get(key))[key] ?? null, `room:${room}`);
  const setMode = (show) => options.evaluate((v) => chrome.storage.local.set({ 'room:first': v }), show);
  const inviteTitle = () => chat.evaluate(() => document.querySelector('#face-slip-invite')?.shadowRoot.querySelector('h2').textContent ?? null);
  const waitInvite = (title) =>
    chat.waitForFunction(
      (t) => (document.querySelector('#face-slip-invite')?.shadowRoot.querySelector('h2').textContent ?? null) === t,
      { timeout: 5000, polling: 50 },
      title,
    );
  const choose = (nth) => chat.evaluate((n) => document.querySelector('#face-slip-invite').shadowRoot.querySelectorAll('button')[n].click(), nth);
  const moveTo = (room, name) =>
    page.evaluate((id, text) => {
      history.pushState(null, '', `/ko/rooms/${id}`);
      document.querySelector('[data-testid="chat-header-profile"] span').firstChild.data = text;
    }, room, name);
  const replyDone = () =>
    chat.waitForFunction(() => !document.querySelector('[data-testid="chat-send-button"]').disabled, { timeout: 20_000 });
  const waitCameraOff = async (message) => {
    for (let i = 0; i < 50 && (await cameraOn(browser)); i++) await sleep(200);
    assert.equal(await cameraOn(browser), false, message);
  };
  const say = async (text) => {
    await chat.click('textarea');
    await page.keyboard.type(text);
    await chat.click('[data-testid="chat-send-button"]');
    await sleep(300);
    return chat.evaluate(() => window.sent.at(-1));
  };

  // 처음 들어온 방에서는 보여줄지 묻고, 그동안 카메라도 표시도 없다. 준비 전에 고르면 설정 페이지가 열린다.
  await waitInvite('유나은이 당신의 표정을 보고 싶어 해요');
  assert.equal(await chip(), null);
  await choose(0);
  await options.waitForFunction(() => document.visibilityState === 'visible', { timeout: 5000 });
  assert.equal(await choice('first'), null, '무표정을 재기 전인데 모드가 켜짐');
  const origin = await options.evaluate(async () => (await chrome.storage.session.get('origin')).origin);
  assert.deepEqual(origin.room, { id: 'first', name: '유나은' });
  await page.bringToFront();

  // 메뉴에 항목이 생기고, 준비 전에 누르면 역시 설정 페이지가 열린다.
  const modeRow = () => page.evaluate(() => document.querySelector('#face-slip-mode')?.innerText.replace(/\s+/g, ' ') ?? null);
  const enabled = async () => (await choice('first')) ?? false;
  assert.equal(await modeRow(), null);
  await page.click('#open');
  await page.waitForSelector('#face-slip-mode');
  assert.match(await modeRow(), /표정 읽기 ?사용 안 함/);
  assert.equal(await page.$eval('#face-slip-register', (e) => e.hidden), true);
  await page.click('#face-slip-mode');
  await sleep(1000);
  assert.equal(await enabled(), false, '무표정을 재기 전인데 모드가 켜짐');
  assert.equal(await options.evaluate(() => document.visibilityState), 'visible', '설정 페이지가 앞으로 나오지 않음');

  // 준비한 뒤에는 메뉴에서 켜고 끈다. 메뉴를 닫았다 열어도 하나만 있다.
  await saveNeutral(options);
  await page.bringToFront();
  await page.click('#face-slip-mode');
  await sleep(500);
  assert.equal(await enabled(), true);
  assert.match(await modeRow(), /표정 읽기 ?사용 중/);
  await page.click('#open');
  await page.click('#open');
  await sleep(300);
  assert.equal(await page.$$eval('#face-slip-mode', (e) => e.length), 1);
  assert.match(await modeRow(), /사용 중/);
  // 켜져 있을 때는 묻지 않고, 한 번 더 눌러 끄면 잘 안 잡히는지 묻는다. 메뉴를 다시 열면 사라진다.
  const asking = () => page.$eval('#face-slip-register', (e) => !e.hidden);
  assert.equal(await asking(), false);
  await page.click('#face-slip-mode');
  await sleep(500);
  assert.equal(await enabled(), false);
  assert.equal(await asking(), true);
  await page.click('#open');
  await page.click('#open');
  await sleep(300);
  assert.equal(await asking(), false);
  await page.click('#open');

  // 방마다 따로 묻고 기억한다. 고르지 않고 보내면 보여주지 않는 것으로 본다.
  assert.equal(await inviteTitle(), null, '이미 고른 방에서 또 물음');
  await moveTo('second', '도하나');
  await waitInvite('도하나가 당신의 표정을 보고 싶어 해요');
  await choose(0);
  await waitInvite(null);
  assert.equal(await choice('second'), true);
  assert.equal(await chip(), '도하나가 답할 때 당신의 표정을 지켜봐요');
  await moveTo('third', '서이현');
  await waitInvite('서이현이 당신의 표정을 보고 싶어 해요');
  assert.equal(await chip(), null, '옆 방의 모드가 새 방에 남아 있음');
  assert.equal(await say('안녕.'), '안녕.');
  await waitInvite(null);
  assert.equal(await choice('third'), false);
  await moveTo('fourth', '강지우');
  await waitInvite('강지우가 당신의 표정을 보고 싶어 해요');
  await choose(1);
  await waitInvite(null);
  assert.equal(await choice('fourth'), false);
  await moveTo('first', '유나은');
  await sleep(500);
  assert.equal(await inviteTitle(), null);
  assert.equal(await chip(), null);
  console.log('1. 방마다 묻기, 메뉴에서 켜고 끄기 통과');

  // 꺼져 있으면 답장이 와도 아무것도 뜨지 않고 카메라도 켜지지 않는다.
  await page.bringToFront();
  await chat.evaluate(() => window.reply(1500));
  for (let i = 0; i < 12; i++) {
    assert.equal(await cameraOn(browser), false, '꺼져 있는데 카메라가 켜짐');
    assert.equal(await chip(), null);
    await sleep(300);
  }
  await replyDone();
  console.log('2. 꺼져 있을 때 통과');

  // 켜면 답장마다 카메라가 켜지고, 답장이 끝날 때까지 본다. 포착한 것은 답을 쓰기 시작하면 알린다.
  // 답장이 끝나고 15초 안에 켜면 그 답장부터 읽으므로, 그 시간이 지난 뒤에 켠다.
  await sleep(15_500);
  await setMode(true);
  await waitChip(IDLE);
  assert.equal(await cameraOn(browser), false, '답장이 없는데 카메라가 켜짐');
  for (const nth of [1, 2]) {
    await chat.evaluate(() => window.reply(14_000));
    await waitChip(READING);
    assert.equal(await cameraOn(browser), true);
    await replyDone();
    assert.equal(await chip(), READING, '다 읽기 전에 포착을 알림');
    assert.equal(await cameraOn(browser), true, '답장이 끝나기 전에 카메라가 꺼짐');
    await chat.click('textarea');
    await page.keyboard.type('어, ');
    await waitChip(CAUGHT);
    await waitCameraOff('답을 쓰기 시작했는데 카메라가 켜져 있음');
    const sent = await say('잘 다녀와.');
    console.log(`3-${nth}. 전송된 말:`, sent);
    assert.match(sent, /^어, 잘 다녀와\. \*.*(웃|입꼬리).*\*$/);
    assert.equal(await chip(), IDLE, '보낸 뒤에도 포착 표시가 남아 있음');
    assert.equal(await cameraOn(browser), false, '답장을 읽지 않는데 카메라가 켜져 있음');
  }

  // 다른 탭에 가면 꺼지고 돌아오면 이어서 읽는다. 포착한 표정은 뺄 수 있다.
  await chat.evaluate(() => window.reply(14_000));
  await waitChip(READING);
  await options.bringToFront();
  await sleep(700);
  assert.equal(await cameraOn(browser), false, '다른 탭에 있는데 카메라가 켜져 있음');
  await page.bringToFront();
  await replyDone();
  // 답을 쓰지 않아도 15초가 지나면 읽기를 마치고 알린다.
  await waitChip(CAUGHT, 20_000);
  await waitCameraOff('다 읽었는데 카메라가 켜져 있음');
  await clickChip();
  await waitChip(IDLE);
  assert.equal(await say('그래.'), '그래.');
  console.log('4. 다른 탭에 다녀오기, 포착한 표정 빼기 통과');

  // 답장이 다 나온 뒤에 웃음이 그치면, 웃음이 사라진 것이 아니라 웃은 것으로 전한다.
  await chat.evaluate(() => window.reply(500));
  await waitChip(READING);
  await waitChip(CAUGHT, 25_000);
  const smiled = await say('그래.');
  console.log('4-2. 전송된 말:', smiled);
  assert.match(smiled, /그 말을 듣는 동안, /);

  // 표정을 들킨 채로 다른 방에 가면, 그 표정은 따라가지 않는다.
  await chat.evaluate(() => window.reply(500));
  await waitChip(CAUGHT, 30_000);
  await moveTo('second', '도하나');
  await waitChip('도하나가 답할 때 당신의 표정을 지켜봐요');
  assert.equal(await say('그래.'), '그래.', '앞 방의 표정이 다른 방에 붙음');
  await moveTo('first', '유나은');
  await waitChip(IDLE);

  // 입력하지 않고 바로 보내면, 알린 적이 없는 표정은 붙이지 않는다.
  await chat.evaluate(() => window.reply(8000));
  await waitChip(READING);
  await replyDone();
  await chat.evaluate(() => { document.querySelector('textarea').value = '응'; });
  await chat.click('[data-testid="chat-send-button"]');
  await sleep(300);
  assert.equal(await chat.evaluate(() => window.sent.at(-1)), '응');

  // 답을 쓰기 시작하면 꺼진다.
  await chat.evaluate(() => window.reply(1000));
  await waitChip(READING);
  await chat.click('textarea');
  await page.keyboard.type('음');
  await waitCameraOff('답을 쓰기 시작했는데 카메라가 켜져 있음');
  await replyDone();
  console.log('5. 알리지 않은 표정은 안 붙이기, 입력 시작하면 끄기 통과');

  // 읽는 도중에 모드를 끈다.
  await chat.evaluate(() => window.reply(5000));
  await waitChip(READING);
  await setMode(false);
  await waitChip(null);
  await waitCameraOff('모드를 껐는데 카메라가 켜져 있음');
  await replyDone();
  await setMode(true);
  console.log('6. 읽는 중에 모드 끄기 통과');

  // 읽는 도중에 대화방을 나간다.
  await chat.evaluate(() => window.reply(8000));
  await waitChip(READING);
  await page.close();
  await waitCameraOff('탭을 닫았는데 카메라가 켜져 있음');
  console.log('7. 탭 닫으면 끄기 통과');

  await sleep(62_000);
  assert.equal(browser.targets().some((t) => t.url().endsWith('/offscreen.html')), false, '오래 안 썼는데 모델이 남아 있음');
  console.log('8. 1분 뒤 정리 통과');
} finally {
  await browser.close();
}
