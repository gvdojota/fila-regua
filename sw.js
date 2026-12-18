const CACHE_NAME = 'naregua-v3';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const titulo = data.titulo || 'Na Régua';
  const opcoes = {
    body: data.mensagem || 'Nova atualização na barbearia!',
    icon: './img/logo.jpeg',
    badge: './img/logo.jpeg',
    vibrate: [250, 120, 250, 120, 350],
    requireInteraction: true,
    tag: data.tag || 'naregua-alerta',
    renotify: true,
    data: { url: data.url || './' }
  };
  event.waitUntil(self.registration.showNotification(titulo, opcoes));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        if (clients.length) return clients[0].focus();
        return self.clients.openWindow(event.notification.data?.url || './');
      })
  );
});
