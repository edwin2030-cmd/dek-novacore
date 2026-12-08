/* NovaCore como app: instalar en computadora, Android e iPhone.
   Cualquier botón con data-pwa="install" abre la instalación. */
(function () {
  'use strict';
  const html = document.documentElement;
  const ua = navigator.userAgent || '';
  const esIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalada = () =>
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    navigator.standalone === true;
  let aviso = null; // evento beforeinstallprompt

  const actualizar = () => {
    html.classList.toggle('pwa-instalada', instalada());
    // Botón visible si el navegador permite instalar, o en iPhone (instrucciones)
    html.classList.toggle('pwa-puede', !instalada() && (Boolean(aviso) || esIOS));
  };

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    aviso = e;
    actualizar();
  });
  window.addEventListener('appinstalled', () => {
    aviso = null;
    actualizar();
    toast('¡NovaCore quedó instalada! Ya la puedes abrir desde su ícono.');
  });

  function toast(msg) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const t = document.createElement('div');
    t.className = 'toast ok';
    t.textContent = msg;
    root.appendChild(t);
    setTimeout(() => t.classList.add('out'), 4000);
    setTimeout(() => t.remove(), 4400);
  }

  function ventana(titulo, cuerpo) {
    const root = document.getElementById('modal-root');
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${titulo}">
      <div class="modal-head"><div><h3>${titulo}</h3></div></div>
      <div class="pwa-pasos">${cuerpo}</div>
      <div class="modal-actions"><button class="btn primary" type="button" data-cerrar>Entendido</button></div>
    </div>`;
    const cerrar = () => wrap.remove();
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-cerrar]')) cerrar(); });
    root.appendChild(wrap);
  }

  async function instalar() {
    if (instalada()) return toast('NovaCore ya está instalada en este dispositivo.');
    if (aviso) {
      aviso.prompt();
      const r = await aviso.userChoice.catch(() => null);
      if (r && r.outcome === 'accepted') aviso = null;
      actualizar();
      return;
    }
    if (esIOS) {
      return ventana('Instalar en iPhone / iPad', `<ol>
        <li>Abre esta página en <b>Safari</b>.</li>
        <li>Toca el botón <b>Compartir</b> <span class="pwa-ico">⬆︎</span> (abajo o arriba).</li>
        <li>Elige <b>“Agregar a pantalla de inicio”</b> y luego <b>Agregar</b>.</li>
      </ol><p class="muted sm">Aparecerá el ícono de NovaCore y se abrirá como una app.</p>`);
    }
    ventana('Instalar NovaCore', `<ol>
      <li><b>Computadora (Chrome o Edge):</b> toca el ícono de instalar <span class="pwa-ico">⊕</span> a la derecha de la barra de direcciones, o el menú ⋮ → <b>“Instalar NovaCore”</b>.</li>
      <li><b>Android (Chrome):</b> menú ⋮ → <b>“Agregar a pantalla principal”</b> o <b>“Instalar app”</b>.</li>
      <li><b>iPhone:</b> en Safari, Compartir → <b>“Agregar a pantalla de inicio”</b>.</li>
    </ol>`);
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pwa="install"]');
    if (!b) return;
    e.preventDefault();
    instalar();
  });

  // Aviso de sin conexión
  const red = () => html.classList.toggle('sin-red', !navigator.onLine);
  window.addEventListener('online', () => { red(); toast('Conexión recuperada.'); });
  window.addEventListener('offline', red);
  red();
  actualizar();
})();
