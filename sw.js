'use strict';

const cachePrefix = 'simple-jp-calendar:' + self.registration.scope + ':';
const cacheName = cachePrefix + 'v7';
const files = [
  './', './index.html', './styles.css', './app.js', './notifications.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];
const appUrls = new Set(files.map((path) => new URL(path, self.registration.scope).href));

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...appUrls].map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !appUrls.has(event.request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(event.request)) || fetch(event.request);
  })());
});

self.addEventListener('push', (event) => {
  let tag;
  try {
    tag = event.data?.json()?.tag;
  } catch {
    tag = undefined;
  }
  event.waitUntil(self.registration.showNotification('カレンダー', {
    body: '10分後に予定があります',
    icon: './icons/icon-192.png',
    tag,
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find((window) => window.url.startsWith(self.registration.scope));
    if (existing) await existing.focus();
    else await self.clients.openWindow(self.registration.scope);
  })());
});
