/* ============================================
   BASPAR PLASTICS - Push Client (Supabase) - v2
   ============================================ */

const VAPID_PUBLIC_KEY = 'BJvIp59Ma5kGlCAvnez-2p75YXQhJgjg-3X44VNo3K9hCmUOI22DeVm8b1B07akXb-hj94wICsWLQ26ocr8tSbc';

let PUSH_SUBSCRIPTION = null;

// ===== ثبت Service Worker =====
async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    console.warn('[PUSH] Service Worker پشتیبانی نمی‌شود');
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.register('./service-worker.js');
    console.log('[PUSH] Service Worker ثبت شد:', reg.scope);
    return reg;
  } catch (err) {
    console.error('[PUSH] خطا در ثبت SW:', err);
    return null;
  }
}

// ===== درخواست اجازه =====
async function requestPushPermission() {
  if (!('Notification' in window)) {
    toast('❌ مرورگر شما از نوتیفیکیشن پشتیبانی نمی‌کند', 'err');
    return false;
  }
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') {
    toast('❌ نوتیفیکیشن بلاک شده. از تنظیمات مرورگر فعال کنید', 'err');
    return false;
  }
  const perm = await Notification.requestPermission();
  return perm === 'granted';
}

// ===== فعال‌سازی Push =====
async function enablePushNotifications() {
  try {
    const granted = await requestPushPermission();
    if (!granted) {
      toast('❌ اجازه نوتیفیکیشن داده نشد', 'err');
      return false;
    }

    const reg = await registerServiceWorker();
    if (!reg) {
      toast('❌ ثبت Service Worker شکست خورد', 'err');
      return false;
    }
    await navigator.serviceWorker.ready;

    let subscription = await reg.pushManager.getSubscription();
    if (subscription) {
      console.log('[PUSH] اشتراک از قبل وجود دارد:', subscription.endpoint);
      PUSH_SUBSCRIPTION = subscription;
      await saveSubscriptionToSupabase(subscription);
      localStorage.setItem('push_enabled', '1');
      updatePushButton();
      toast('اشتراک شما از قبل فعال است', 'info');
      return true;
    }

    // ساخت اشتراک جدید با کلید ثابت
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
    });
    PUSH_SUBSCRIPTION = subscription;

    await saveSubscriptionToSupabase(subscription);

    console.log('[PUSH] ✅ فعال شد');
    toast('✅ نوتیفیکیشن فعال شد', 'ok');
    localStorage.setItem('push_enabled', '1');
    updatePushButton();
    return true;
  } catch (err) {
    console.error('[PUSH] خطا:', err);
    toast('❌ خطا در فعال‌سازی: ' + err.message, 'err');
    return false;
  }
}

// ===== ذخیره اشتراک در Supabase =====
async function saveSubscriptionToSupabase(subscription) {
  if (typeof USER === 'undefined' || !USER) {
    console.warn('[PUSH] USER وجود ندارد');
    return;
  }
  const subJson = subscription.toJSON();
  try {
    const existing = await pb.collection('push_subscriptions').getList(1, 1, {
      filter: 'endpoint = "' + subJson.endpoint.replace(/"/g, '\\"') + '"'
    });
    if (existing.items && existing.items.length > 0) {
      console.log('[PUSH] Subscription از قبل در DB هست');
      return;
    }
    await pb.collection('push_subscriptions').create({
      user_id: USER.id,
      endpoint: subJson.endpoint,
      p256dh: subJson.keys.p256dh,
      auth: subJson.keys.auth,
      user_agent: navigator.userAgent
    });
    console.log('[PUSH] Subscription در DB ذخیره شد');
  } catch (err) {
    console.error('[PUSH] خطا در ذخیره Subscription:', err);
    throw err;
  }
}

// ===== غیرفعال‌سازی =====
async function disablePushNotifications() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      try {
        const existing = await pb.collection('push_subscriptions').getList(1, 1, {
          filter: 'endpoint = "' + sub.endpoint.replace(/"/g, '\\"') + '"'
        });
        if (existing.items && existing.items.length > 0) {
          await pb.collection('push_subscriptions').delete(existing.items[0].id);
        }
      } catch (e) { console.warn('[PUSH] حذف از DB:', e); }

      await sub.unsubscribe();
    }
    localStorage.removeItem('push_enabled');
    updatePushButton();
    toast('🔕 نوتیفیکیشن غیرفعال شد', 'ok');
  } catch (err) {
    console.error('[PUSH] خطا:', err);
  }
}

// ===== بررسی وضعیت =====
async function checkPushStatus() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return !!sub;
  } catch (err) {
    return false;
  }
}

// ===== آپدیت دکمه =====
async function updatePushButton() {
  const btn = document.getElementById('pushToggleBtn');
  if (!btn) return;
  const enabled = await checkPushStatus();
  if (enabled) {
    btn.innerHTML = '🔔';
    btn.title = 'نوتیفیکیشن فعال';
    btn.style.background = 'rgba(22,163,74,.25)';
  } else {
    btn.innerHTML = '🔕';
    btn.title = 'فعال‌سازی نوتیفیکیشن';
    btn.style.background = 'rgba(255,255,255,.12)';
  }
}

// ===== Helpers =====
function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// ===== Re-subscribe خودکار =====
async function autoReSubscribe() {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    if (Notification.permission !== 'granted') return;

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();

    if (!sub) {
      console.log('[PUSH] No subscription, creating...');
      if (typeof enablePushNotifications === 'function') await enablePushNotifications();
      return;
    }

    await saveSubscriptionToSupabase(sub);
    console.log('[PUSH] Auto re-registered');
  } catch (err) {
    console.error('[PUSH] Auto re-subscribe error:', err);
  }
}

window.autoReSubscribe = autoReSubscribe;
window.enablePushNotifications = enablePushNotifications;
window.disablePushNotifications = disablePushNotifications;
window.updatePushButton = updatePushButton;
window.checkPushStatus = checkPushStatus;
window.registerServiceWorker = registerServiceWorker;
window.subscribeToPush = enablePushNotifications;