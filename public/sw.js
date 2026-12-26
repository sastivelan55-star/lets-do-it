const CACHE_NAME = 'life-os-shell-v6';
const APP_SHELL = ['/', '/index.html', '/manifest.json', '/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/badge-72.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  if (!self.registration || !self.registration.active) {
    self.skipWaiting();
  }
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys
      .filter((key) => key !== CACHE_NAME)
      .map((key) => caches.delete(key))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.includes('/node_modules/')
  ) {
    return;
  }

  // Never cache/mutate API writes. Read-only news/weather use NetworkFirst so
  // the last successful response remains readable offline.
  // The News reader keeps a coherent snapshot. Caching individual change pages
  // would grow the cache per cursor and replay stale deltas after a failure.
  if (url.pathname === '/api/news' && url.searchParams.has('stream')) return;
  if (url.pathname === '/api/news' || url.pathname === '/api/weather') {
    event.respondWith(
      fetch(event.request).then((response) => {
        if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(event.request, response.clone()));
        return response;
      }).catch(() => caches.match(event.request).then((cached) => cached || new Response(JSON.stringify({ offline: true, items: [] }), { headers: { 'Content-Type': 'application/json' } })))
    );
    return;
  }
  if (url.pathname.startsWith('/api/')) return;

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          return response;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => {
      if (response.ok && response.type === 'basic') {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
      }
      return response;
    }))
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'Life OS Reminder', body: event.data.text() };
  }

  const title = payload.title || 'Life OS Reminder';
  const body = payload.body || 'Scheduled task reminder';
  const taskId = payload.taskId || null;
  const unreadCount = Number(payload.unreadCount || 0);

  if (self.navigator && typeof self.navigator.setAppBadge === 'function' && unreadCount > 0) {
    event.waitUntil(self.navigator.setAppBadge(unreadCount).catch(() => {}));
  }

  const options = {
    body,
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-72.png',
    tag: taskId ? `task-${taskId}` : 'lifeos-reminder',
    renotify: true,
    data: {
      taskId,
      actionToken: payload.actionToken || null,
      type: payload.type || 'custom',
    },
    actions: taskId
      ? [
          { action: 'complete', title: 'Mark completed' },
          { action: 'reschedule', title: 'Reschedule' },
        ]
      : [],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const taskId = data.taskId;
  const actionToken = data.actionToken;

  if (event.action === 'complete' && taskId && actionToken) {
    event.waitUntil(
      fetch('/api/tasks/complete-from-notification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId, actionToken }),
      })
        .then(async (res) => {
          if (res.ok && self.navigator && typeof self.navigator.clearAppBadge === 'function') {
            self.navigator.clearAppBadge().catch(() => {});
          }
          const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
          for (const client of allClients) {
            client.postMessage({ type: 'TASK_COMPLETED_FROM_NOTIFICATION', taskId });
          }
        })
        .catch(() => {})
    );
    return;
  }

  const targetUrl =
    event.action === 'reschedule' && taskId
      ? `/?rescheduleTask=${encodeURIComponent(taskId)}`
      : taskId
        ? `/?taskId=${encodeURIComponent(taskId)}`
        : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
