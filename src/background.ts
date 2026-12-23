import type { Request, SetupOrigin } from './messages';

let opening: Promise<void> = Promise.resolve();

async function isRunning(): Promise<boolean> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  return contexts.length > 0;
}

async function open(): Promise<void> {
  if (await isRunning()) return;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: [chrome.offscreen.Reason.USER_MEDIA],
    justification: '답장을 읽는 동안 웹캠 영상에서 표정 수치를 계산합니다. 영상은 저장하거나 전송하지 않습니다.',
  });
}

// 동시에 두 번 열지 않도록 순서대로 처리한다.
function openInOrder(): Promise<boolean> {
  const done = opening.then(open);
  opening = done.catch((error) => console.error('[표정 들킴]', error));
  return done.then(
    () => true,
    () => false,
  );
}

async function openSetup(origin: SetupOrigin | null): Promise<void> {
  await chrome.storage.session.set({ origin });
  await chrome.runtime.openOptionsPage();
}

chrome.runtime.onMessage.addListener((request: Request, sender, respond) => {
  const tabId = sender.tab?.id;
  switch (request.type) {
    case 'ensure-offscreen':
      void openInOrder().then(respond);
      return true;
    case 'open-setup':
      void openSetup(request.room && tabId !== undefined ? { room: request.room, tabId } : null);
      return undefined;
    case 'ask-room':
    case 'room':
      // 받을 쪽이 아직 없으면 실패한다. 나중에 준비된 쪽이 다시 묻는다.
      if (tabId !== undefined) chrome.tabs.sendMessage(tabId, request).catch(() => undefined);
      return undefined;
  }
});

chrome.action.onClicked.addListener(() => void openSetup(null));
