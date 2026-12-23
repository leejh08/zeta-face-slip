import { DEFAULT_SCALE, type Levels, type Profile, type Scale, type Shapes } from './levels';

export type Slip = 'smile-lost' | 'surprise' | 'frown' | 'smile';

/** 제타 대화방. 바깥 페이지만 알고 있다. */
export type Room = { id: string; name: string };

/**
 * 백그라운드에 하는 부탁.
 * ask-room과 room은 같은 탭의 바깥 페이지와 채팅 화면이 주고받는 것으로, 백그라운드가 전해 준다.
 */
export type Request =
  | { type: 'ensure-offscreen' }
  | { type: 'open-setup'; room: Room | null }
  | { type: 'ask-room' }
  | { type: 'room'; room: Room | null };

/**
 * 카메라는 Offscreen Document와 연결(port)이 이어진 동안에만 켜진다.
 * 탭을 닫거나 다른 페이지로 가면 연결이 끊기면서 카메라도 꺼진다.
 */
export type CameraClient = 'reading' | 'setup';

/** 무표정을 재는 시간. 설정 페이지의 막대도 여기에 맞춰 찬다. */
export const CALIBRATE_MS = 3000;

export type ToCamera = { type: 'calibrate' } | { type: 'watch'; profile: Profile };

export type FromCamera =
  | { type: 'ready' }
  | { type: 'calibrating' }
  | { type: 'calibrated'; baseline: Levels }
  | { type: 'calibrate-failed' }
  | { type: 'slip'; slip: Slip }
  /** 설정 페이지에만 보낸다. 얼굴이 안 보이면 null. */
  | { type: 'sample'; shapes: Shapes | null }
  | { type: 'error'; reason: string };

/** 모든 대화방에서 같이 쓰는 값. scale은 내 표정을 등록했을 때만 있다. */
export type Stored = { baseline?: Levels; scale?: Scale };

export const readStored = () => chrome.storage.local.get<Stored>(['baseline', 'scale']);

export const toProfile = ({ baseline, scale }: Stored): Profile | null =>
  baseline ? { baseline, scale: scale ?? DEFAULT_SCALE } : null;

const choiceKey = (roomId: string) => `room:${roomId}`;

/** 이 방에서 표정을 보여주기로 했는지. 아직 고르지 않았으면 undefined. */
export async function readChoice(roomId: string): Promise<boolean | undefined> {
  const key = choiceKey(roomId);
  return (await chrome.storage.local.get<Record<string, boolean>>(key))[key];
}

export const saveChoice = (roomId: string, show: boolean) => chrome.storage.local.set({ [choiceKey(roomId)]: show });

/** 설정 페이지를 연 대화방. 마치면 이 방의 모드를 켜고 이 탭으로 돌아간다. */
export type SetupOrigin = { room: Room; tabId: number };

export const readOrigin = async () => (await chrome.storage.session.get<{ origin?: SetupOrigin }>('origin')).origin ?? null;
