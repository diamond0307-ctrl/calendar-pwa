'use strict';

(() => {
  const api = 'https://calendar-pwa-notifications.art-4-being0801.workers.dev';
  const storageKey = 'simple-jp-calendar.reminders.v1';
  const button = document.querySelector('#reminder-toggle');
  const status = document.querySelector('#reminder-status');
  const isStandalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (location.origin !== 'https://diamond0307-ctrl.github.io' || !('serviceWorker' in navigator) ||
      !('PushManager' in window) || !('Notification' in window) || (navigator.standalone === false && !isStandalone)) return;

  let registration;
  let applicationServerKey;
  let subscription;
  let queued = false;
  let syncing = false;
  let lastSent;

  function showStatus(message) {
    status.textContent = message;
    status.hidden = !message;
  }

  function device() {
    return JSON.parse(localStorage.getItem(storageKey) || 'null');
  }

  function scheduleTimes() {
    const timestamps = new Set();
    for (const [day, entries] of Object.entries(storedEvents())) {
      for (const { start } of entries) {
        if (!start) continue;
        const startsAt = new Date(day + 'T' + start).getTime();
        if (startsAt > Date.now()) timestamps.add(startsAt - 10 * 60_000);
      }
    }
    return [...timestamps].sort((a, b) => a - b);
  }

  async function sendSchedule() {
    const current = device();
    if (!current) return;
    const details = Notification.permission === 'granted' && subscription ? subscription.toJSON() : null;
    const payload = {
      subscription: details ? { endpoint: details.endpoint, keys: details.keys } : null,
      times: details ? scheduleTimes() : [],
    };
    const serialized = JSON.stringify(payload);
    if (serialized === lastSent) return;

    const revision = Math.max(Date.now(), current.revision + 1);
    localStorage.setItem(storageKey, JSON.stringify({ ...current, revision }));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(api + '/reminders', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token },
        body: JSON.stringify({ ...payload, revision }),
        keepalive: true,
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Reminder update failed');
      lastSent = serialized;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function sync() {
    queued = true;
    if (syncing) return;
    syncing = true;
    while (queued) {
      queued = false;
      try {
        await sendSchedule();
        if (status.dataset.syncError) {
          delete status.dataset.syncError;
          showStatus('');
        }
      } catch {
        lastSent = undefined;
        status.dataset.syncError = 'true';
        showStatus('通知の予約を更新できませんでした。通信できる状態で開き直してください。');
      }
    }
    syncing = false;
  }

  function showToggle() {
    button.textContent = subscription ? '通知をオフ' : '通知をオン';
  }

  async function prepareKey() {
    const response = await fetch(api + '/key');
    if (!response.ok) throw new Error('Push key unavailable');
    const { publicKey } = await response.json();
    applicationServerKey = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
  }

  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      if (subscription) {
        await subscription.unsubscribe();
        subscription = null;
      } else {
        if (!applicationServerKey) {
          await prepareKey();
          showStatus('もう一度「通知をオン」を押してください。');
          return;
        }
        const current = device();
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
        if (!current) {
          const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
          localStorage.setItem(storageKey, JSON.stringify({ token, revision: 0 }));
        }
      }
      showStatus('');
      showToggle();
      await sync();
    } catch {
      showStatus(Notification.permission === 'denied'
        ? 'iPhoneの「設定 → 通知」でカレンダーの通知を許可してください。'
        : '通知を設定できませんでした。通信できる状態でもう一度お試しください。');
    } finally {
      button.disabled = false;
    }
  });

  async function start() {
    registration = await navigator.serviceWorker.ready;
    subscription = await registration.pushManager.getSubscription();
    showToggle();
    button.hidden = false;
    if (!subscription) prepareKey().catch(() => {});
    document.addEventListener('calendar-events-saved', sync);
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) sync();
    });
    if (device()) sync();
  }

  start().catch(() => {});
})();
