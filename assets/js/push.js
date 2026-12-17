// 웹 푸시: 서비스 워커 등록, 구독/해제, 아이폰 안내
import { b64uToBytes } from './util.js';

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let regP = null;

export function registerSW() {
  if (!('serviceWorker' in navigator) || !isSecureContext) return null;
  regP ??= navigator.serviceWorker.register('sw.js', { scope: './' }).catch(e => { console.warn('sw', e); return null; });
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data?.type === 'open' && typeof e.data.url === 'string' && e.data.url.startsWith(location.origin)) location.href = e.data.url;
  });
  return regP;
}

// 'unsupported' | 'ios-install' | 'denied' | 'on' | 'off'
export async function pushState() {
  if (isIOS() && !standalone()) return 'ios-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await registerSW();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

export async function enablePush(api) {
  const key = await api.push.key();
  if (api.mode === 'demo') {
    const p = await Notification.requestPermission();
    if (p !== 'granted') throw new Error('알림 권한이 허용되지 않았어요. 브라우저 설정에서 허용해 주세요.');
    localStorage.setItem('mk.demo.push', '1');
    return 'demo';
  }
  if (!key) throw new Error('관리자가 아직 웹 푸시 키를 설정하지 않았어요.');
  const p = await Notification.requestPermission();
  if (p !== 'granted') throw new Error('알림 권한이 허용되지 않았어요. 브라우저 설정에서 허용해 주세요.');
  const reg = await registerSW(); if (!reg) throw new Error('이 브라우저는 푸시 알림을 지원하지 않아요.');
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(key) });
  await api.push.register(sub.toJSON());
  return 'on';
}

export async function disablePush(api) {
  localStorage.removeItem('mk.demo.push');
  const reg = await registerSW();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await api.push.unregister(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
}

// 데모 모드: 실제 서버 푸시 대신 이 기기에 바로 알림을 띄워 흐름을 보여 줌
export async function demoLocalNotify(n) {
  if (localStorage.getItem('mk.demo.push') !== '1' || Notification.permission !== 'granted') return;
  const reg = await registerSW();
  reg?.showNotification(n.title, { body: n.body || '', icon: 'assets/icons/icon-192.png', tag: 'mk-demo', data: { url: new URL(n.url || '#/alerts', location.href).href } });
}
