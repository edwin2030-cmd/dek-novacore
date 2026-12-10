// =====================================================
//  NovaCore - Configuracion
// =====================================================
window.NOVACORE_CONFIG = {
  // Direccion de la API en Cloudflare (carpeta api, npx wrangler deploy)
  API_URL: 'https://dek-novacore-api.pedro76porro.workers.dev',

  // Moneda e idioma de los montos
  CURRENCY: 'USD',
  LOCALE: 'es-EC',

  // Muestra la pestana "Activar mi cuenta". Solo pueden activarla los correos
  // que diste de alta en "Negocios" (la API rechaza a los demas).
  ALLOW_SIGNUP: true,

  // Tu WhatsApp de soporte (con codigo de pais) y la mensualidad sugerida
  SOPORTE_WHATSAPP: '50766952340',
  PRECIO_MENSUAL: 20,

  // Enlace del sistema que va en las invitaciones (vacio = la direccion actual)
  APP_URL: '',
};
