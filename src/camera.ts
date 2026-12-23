import type { Profile } from './levels';
import type { CameraClient, FromCamera, Request, Slip, ToCamera } from './messages';

export type CameraEvents = {
  ready: () => void;
  slip: (slip: Slip) => void;
  failed: () => void;
  /** 다른 탭이나 설정 페이지가 카메라를 가져갔다. */
  taken: () => void;
};

export type Camera = {
  /** 표정을 보기 시작한다. 카메라가 켜지는 중이면 켜진 뒤에 시작한다. */
  watch: (profile: Profile) => void;
  close: () => void;
};

/** 답장을 읽는 동안 쓸 카메라를 켠다. close를 부르거나 이 화면이 사라지면 꺼지고, 그 뒤로는 아무것도 알리지 않는다. */
export function openCamera(on: CameraEvents): Camera {
  let port: chrome.runtime.Port | null = null;
  let profile: Profile | null = null;
  let closed = false;

  const sendProfile = () => {
    if (profile) port?.postMessage({ type: 'watch', profile } satisfies ToCamera);
  };

  const connect = async () => {
    const ok: unknown = await chrome.runtime
      .sendMessage({ type: 'ensure-offscreen' } satisfies Request)
      .catch(() => false);
    if (closed) return;
    if (ok !== true) return on.failed();
    port = chrome.runtime.connect({ name: 'reading' satisfies CameraClient });
    port.onMessage.addListener((message: FromCamera) => {
      if (closed) return;
      if (message.type === 'ready') on.ready();
      if (message.type === 'slip') on.slip(message.slip);
      if (message.type === 'error') on.failed();
    });
    port.onDisconnect.addListener(() => {
      if (!closed) on.taken();
    });
    sendProfile();
  };
  void connect();

  return {
    watch: (next) => {
      profile = next;
      sendProfile();
    },
    close: () => {
      closed = true;
      port?.disconnect();
    },
  };
}
