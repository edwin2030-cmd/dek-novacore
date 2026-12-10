// D.E.K NovaCore - API en Cloudflare Worker + D1
// Reemplaza a Supabase: cuentas, sesiones, datos de cada negocio y suscripciones.
// Publicar: npx wrangler deploy   (desde la carpeta api)

const DIAS_GRACIA = 3;
const SESION_DIAS = 60;
const MAX_FALLOS = 5, BLOQUEO_MIN = 15;

// ---------- utilidades ----------
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (txt) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)));
async function hashClave(clave, sal) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(sal), iterations: 10000 }, k, 256));
}
const iguales = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const uuid = () => crypto.randomUUID();
const aleatorio = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
// Fecha de hoy en Panamá (UTC-5, sin horario de verano)
const hoy = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
const sumarDias = (f, d) => { const x = new Date(f + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
const sumarMeses = (f, m) => {
  const [y, mo, d] = f.split('-').map(Number);
  const x = new Date(Date.UTC(y, mo - 1 + m, 1, 12));
  const ultimo = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0, 12)).getUTCDate();
  x.setUTCDate(Math.min(d, ultimo));
  return x.toISOString().slice(0, 10);
};
const fmt = (f) => f.split('-').reverse().join('/');
const fechaOk = (f) => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f);
const limpio = (v) => (v === undefined || v === null || (typeof v === 'string' && v.trim() === '') ? null : typeof v === 'string' ? v.trim() : v);

class Fallo extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

function cors(req, env) {
  const origen = req.headers.get('Origin') || '';
  const permitidos = String(env.ORIGENES || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = permitidos.includes(origen) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origen);
  return {
    'Access-Control-Allow-Origin': ok ? origen : permitidos[0] || '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
const json = (data, status, h) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...h } });

// ---------- tablas que puede tocar cada usuario ----------
const TABLAS = {
  clientes: { cols: ['nombre', 'empresa', 'email', 'telefono', 'notas'], req: ['nombre'] },
  proyectos: { cols: ['cliente_id', 'nombre', 'descripcion', 'tipo', 'estado', 'precio_total', 'fecha_inicio', 'fecha_entrega'], req: ['nombre'] },
  ingresos: { cols: ['proyecto_id', 'cliente_id', 'tipo', 'concepto', 'monto', 'fecha', 'metodo_pago', 'notas'], req: ['concepto', 'monto'] },
  gastos: { cols: ['proyecto_id', 'categoria', 'concepto', 'monto', 'fecha', 'metodo_pago', 'notas'], req: ['concepto', 'monto'] },
};
const ESTADOS_PROY = ['cotizacion', 'en_progreso', 'pausado', 'terminado', 'cancelado'];
const TIPOS_ING = ['anticipo', 'abono', 'pago_completo', 'mantenimiento', 'suscripcion', 'otro'];
const NEG_COLS = ['email', 'nombre', 'contacto', 'telefono', 'rubro', 'precio_mensual', 'estado', 'pagado_hasta', 'notas'];

const ORDEN = {
  clientes: 'nombre collate nocase',
  ingresos: 'fecha desc, created_at desc',
  gastos: 'fecha desc, created_at desc',
};

// ---------- cuenta ----------
async function esAdmin(env, uid) { return !!(await env.DB.prepare('select 1 from admins where user_id = ?').bind(uid).first()); }
async function cuenta(env, uid) {
  const admin = await esAdmin(env, uid);
  const n = await env.DB.prepare('select * from negocios where user_id = ?').bind(uid).first();
  const activa = admin || !!(n && n.estado === 'activo' && hoy() <= sumarDias(n.pagado_hasta, DIAS_GRACIA));
  return {
    es_admin: admin, activa, gracia: DIAS_GRACIA, hoy: hoy(),
    negocio: n ? { nombre: n.nombre, telefono: n.telefono, rubro: n.rubro, tipos: n.tipos ? JSON.parse(n.tipos) : null, precio_mensual: n.precio_mensual, estado: n.estado, pagado_hasta: n.pagado_hasta } : null,
  };
}

async function nuevaSesion(env, uid) {
  const token = aleatorio(32);
  await env.DB.prepare('insert into sesiones (token, user_id, expira) values (?, ?, ?)').bind(await sha256(token), uid, Date.now() + SESION_DIAS * 86400000).run();
  return token;
}
async function usuarioDeToken(env, req) {
  const m = /^Bearer\s+([a-f0-9]{64})$/i.exec(req.headers.get('Authorization') || '');
  if (!m) return null;
  const fila = await env.DB.prepare('select u.id, u.email, s.expira, s.token from sesiones s join usuarios u on u.id = s.user_id where s.token = ?').bind(await sha256(m[1])).first();
  if (!fila) return null;
  if (fila.expira < Date.now()) { await env.DB.prepare('delete from sesiones where token = ?').bind(fila.token).run(); return null; }
  // Alarga la sesión si se usa (cuando le queda menos de la mitad)
  if (fila.expira - Date.now() < (SESION_DIAS / 2) * 86400000) await env.DB.prepare('update sesiones set expira = ? where token = ?').bind(Date.now() + SESION_DIAS * 86400000, fila.token).run();
  return { id: fila.id, email: fila.email, tokenHash: fila.token };
}

async function revisarBloqueo(env, email) {
  const f = await env.DB.prepare('select * from intentos where email = ?').bind(email).first();
  if (f && f.hasta > Date.now()) throw new Fallo('Demasiados intentos. Espera unos minutos.', 429);
}
async function anotarFallo(env, email) {
  await env.DB.prepare(`insert into intentos (email, fallos, hasta) values (?, 1, 0)
    on conflict(email) do update set fallos = case when intentos.hasta > 0 and intentos.hasta < ? then 1 else intentos.fallos + 1 end,
      hasta = case when (case when intentos.hasta > 0 and intentos.hasta < ? then 1 else intentos.fallos + 1 end) >= ? then ? else 0 end`)
    .bind(email, Date.now(), Date.now(), MAX_FALLOS, Date.now() + BLOQUEO_MIN * 60000).run();
}

const correoOk = (e) => typeof e === 'string' && /^\S+@\S+\.\S+$/.test(e);
const normCorreo = (e) => String(e || '').trim().toLowerCase();

async function login(env, b) {
  const email = normCorreo(b.email), clave = String(b.password || '');
  if (!correoOk(email) || !clave) throw new Fallo('Invalid login credentials', 400);
  await revisarBloqueo(env, email);
  const u = await env.DB.prepare('select * from usuarios where email = ?').bind(email).first();
  if (!u || !iguales(await hashClave(clave, u.sal), u.clave)) { await anotarFallo(env, email); throw new Fallo('Invalid login credentials', 400); }
  await env.DB.prepare('delete from intentos where email = ?').bind(email).run();
  return { token: await nuevaSesion(env, u.id), user: { id: u.id, email: u.email } };
}

async function signup(env, b) {
  const email = normCorreo(b.email), clave = String(b.password || '');
  if (!correoOk(email)) throw new Fallo('Escribe un correo válido.');
  if (clave.length < 6) throw new Fallo('Password should be at least 6 characters');
  await revisarBloqueo(env, email);
  if (await env.DB.prepare('select 1 from usuarios where email = ?').bind(email).first()) throw new Fallo('User already registered');

  const hayAdmin = !!(await env.DB.prepare('select 1 from admins limit 1').first());
  const esPrimerAdmin = !hayAdmin && env.ADMIN_EMAIL && normCorreo(env.ADMIN_EMAIL) === email;
  const neg = await env.DB.prepare('select id from negocios where email = ? and user_id is null').bind(email).first();
  if (!neg && !esPrimerAdmin) { await anotarFallo(env, email); throw new Fallo('NOVACORE_SIN_INVITACION'); }

  const id = uuid(), sal = aleatorio(16);
  const pasos = [env.DB.prepare('insert into usuarios (id, email, clave, sal) values (?, ?, ?, ?)').bind(id, email, await hashClave(clave, sal), sal)];
  if (esPrimerAdmin) {
    pasos.push(env.DB.prepare('insert into admins (user_id) values (?)').bind(id));
    if (neg) pasos.push(env.DB.prepare('update negocios set user_id = ? where id = ?').bind(id, neg.id));
    else pasos.push(env.DB.prepare(`insert into negocios (id, user_id, email, nombre, rubro, precio_mensual, pagado_hasta) values (?, ?, ?, 'D.E.K NovaCore', 'desarrollo', 0, '2099-12-31')`).bind(uuid(), id, email));
  } else {
    pasos.push(env.DB.prepare('update negocios set user_id = ? where id = ?').bind(id, neg.id));
  }
  await env.DB.batch(pasos);
  return { token: await nuevaSesion(env, id), user: { id, email } };
}

// ---------- datos ----------
async function propio(env, tabla, id, uid) {
  if (!id) return null;
  return (await env.DB.prepare(`select id from ${tabla} where id = ? and user_id = ?`).bind(id, uid).first()) ? id : null;
}
async function limpiarFila(env, tabla, d, uid, nueva) {
  const t = TABLAS[tabla], fila = {};
  for (const c of t.cols) if (c in d) fila[c] = limpio(d[c]);
  if (nueva) for (const c of t.req) if (fila[c] === null || fila[c] === undefined) throw new Fallo('Falta: ' + c);
  for (const c of t.req) if (c in fila && fila[c] === null) throw new Fallo('Falta: ' + c);
  if ('monto' in fila) { fila.monto = Number(fila.monto); if (!(fila.monto > 0)) throw new Fallo('El monto debe ser mayor que 0'); }
  if ('precio_total' in fila) { fila.precio_total = Number(fila.precio_total ?? 0); if (!(fila.precio_total >= 0)) throw new Fallo('El precio no es válido'); }
  if ('estado' in fila && tabla === 'proyectos') { if (!ESTADOS_PROY.includes(fila.estado)) fila.estado = 'en_progreso'; }
  if ('tipo' in fila && tabla === 'ingresos') { if (!TIPOS_ING.includes(fila.tipo)) fila.tipo = 'abono'; }
  if ('categoria' in fila && !fila.categoria) fila.categoria = 'otros';
  for (const c of ['fecha', 'fecha_inicio', 'fecha_entrega']) if (c in fila && fila[c] !== null && !fechaOk(fila[c])) throw new Fallo('Fecha no válida');
  if (nueva && (tabla === 'ingresos' || tabla === 'gastos') && !fila.fecha) fila.fecha = hoy();
  if (nueva && tabla === 'proyectos' && !('fecha_inicio' in fila)) fila.fecha_inicio = hoy();
  if ('cliente_id' in fila) fila.cliente_id = await propio(env, 'clientes', fila.cliente_id, uid);
  if ('proyecto_id' in fila) fila.proyecto_id = await propio(env, 'proyectos', fila.proyecto_id, uid);
  return fila;
}

async function leer(env, tabla, uid, admin) {
  if (tabla === 'proyectos_resumen') {
    const { results } = await env.DB.prepare(`
      select p.*, c.nombre as cliente_nombre,
        coalesce(i.t, 0) as total_cobrado,
        max(p.precio_total - coalesce(i.t, 0), 0) as saldo_pendiente,
        coalesce(g.t, 0) as total_gastos,
        coalesce(i.t, 0) - coalesce(g.t, 0) as ganancia
      from proyectos p
      left join clientes c on c.id = p.cliente_id
      left join (select proyecto_id, sum(monto) t from ingresos where user_id = ?1 and proyecto_id is not null group by proyecto_id) i on i.proyecto_id = p.id
      left join (select proyecto_id, sum(monto) t from gastos where user_id = ?1 and proyecto_id is not null group by proyecto_id) g on g.proyecto_id = p.id
      where p.user_id = ?1 order by p.created_at desc`).bind(uid).all();
    return results;
  }
  if (tabla === 'negocios' || tabla === 'pagos_suscripcion') {
    if (!admin) throw new Fallo('Solo el administrador', 403);
    const orden = tabla === 'negocios' ? 'nombre collate nocase' : 'fecha desc, created_at desc';
    const { results } = await env.DB.prepare(`select * from ${tabla} order by ${orden}`).all();
    if (tabla === 'negocios') results.forEach((n) => (n.tipos = n.tipos ? JSON.parse(n.tipos) : null));
    return results;
  }
  if (!TABLAS[tabla]) throw new Fallo('Tabla desconocida', 404);
  const { results } = await env.DB.prepare(`select * from ${tabla} where user_id = ? order by ${ORDEN[tabla] || 'created_at desc'}`).bind(uid).all();
  return results;
}

async function insertar(env, tabla, d, uid, admin) {
  if (tabla === 'negocios') return insertarNegocio(env, d, admin);
  if (!TABLAS[tabla]) throw new Fallo('Tabla desconocida', 404);
  const fila = await limpiarFila(env, tabla, d, uid, true);
  fila.id = uuid(); fila.user_id = uid;
  const cols = Object.keys(fila);
  await env.DB.prepare(`insert into ${tabla} (${cols.join(',')}) values (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => fila[c])).run();
  return env.DB.prepare(`select * from ${tabla} where id = ?`).bind(fila.id).first();
}

async function actualizar(env, tabla, id, d, uid, admin) {
  if (tabla === 'negocios') return actualizarNegocio(env, id, d, admin);
  if (!TABLAS[tabla]) throw new Fallo('Tabla desconocida', 404);
  if (!(await propio(env, tabla, id, uid))) throw new Fallo('No encontrado', 404);
  const fila = await limpiarFila(env, tabla, d, uid, false);
  const cols = Object.keys(fila);
  if (cols.length) await env.DB.prepare(`update ${tabla} set ${cols.map((c) => c + ' = ?').join(', ')} where id = ? and user_id = ?`).bind(...cols.map((c) => fila[c]), id, uid).run();
  return env.DB.prepare(`select * from ${tabla} where id = ?`).bind(id).first();
}

async function borrar(env, tabla, id, uid, admin) {
  if (tabla === 'negocios') {
    if (!admin) throw new Fallo('Solo el administrador', 403);
    const n = await env.DB.prepare('select * from negocios where id = ?').bind(id).first();
    if (!n) return;
    if (n.user_id === uid) throw new Fallo('No puedes borrar tu propio negocio');
    const pasos = [env.DB.prepare('delete from pagos_suscripcion where negocio_id = ?').bind(id), env.DB.prepare('delete from negocios where id = ?').bind(id)];
    if (n.user_id) pasos.push(env.DB.prepare('delete from sesiones where user_id = ?').bind(n.user_id), env.DB.prepare('delete from usuarios where id = ?').bind(n.user_id));
    await env.DB.batch(pasos);
    return;
  }
  if (!TABLAS[tabla]) throw new Fallo('Tabla desconocida', 404);
  if (!(await propio(env, tabla, id, uid))) return;
  const pasos = [];
  if (tabla === 'clientes') pasos.push(
    env.DB.prepare('update proyectos set cliente_id = null where cliente_id = ? and user_id = ?').bind(id, uid),
    env.DB.prepare('update ingresos set cliente_id = null where cliente_id = ? and user_id = ?').bind(id, uid));
  if (tabla === 'proyectos') pasos.push(
    env.DB.prepare('update ingresos set proyecto_id = null where proyecto_id = ? and user_id = ?').bind(id, uid),
    env.DB.prepare('update gastos set proyecto_id = null where proyecto_id = ? and user_id = ?').bind(id, uid));
  pasos.push(env.DB.prepare(`delete from ${tabla} where id = ? and user_id = ?`).bind(id, uid));
  await env.DB.batch(pasos);
}

// ---------- negocios (solo administrador) ----------
function limpiarNegocio(d, nuevo) {
  const f = {};
  for (const c of NEG_COLS) if (c in d) f[c] = limpio(d[c]);
  if ('email' in f) { f.email = normCorreo(f.email); if (!correoOk(f.email)) throw new Fallo('Escribe un correo válido'); }
  if ('nombre' in f && !f.nombre) throw new Fallo('Escribe el nombre del negocio');
  if (nuevo && (!f.email || !f.nombre)) throw new Fallo('Faltan el nombre o el correo');
  if ('precio_mensual' in f) { f.precio_mensual = Number(f.precio_mensual ?? 0); if (!(f.precio_mensual >= 0)) throw new Fallo('La mensualidad no es válida'); }
  if ('estado' in f && !['activo', 'suspendido'].includes(f.estado)) f.estado = 'activo';
  if ('pagado_hasta' in f && !fechaOk(f.pagado_hasta)) throw new Fallo('Fecha no válida');
  if ('rubro' in f && !f.rubro) f.rubro = 'otro';
  return f;
}
async function insertarNegocio(env, d, admin) {
  if (!admin) throw new Fallo('Solo el administrador', 403);
  const f = limpiarNegocio(d, true);
  f.id = uuid(); if (!f.pagado_hasta) f.pagado_hasta = hoy();
  if (await env.DB.prepare('select 1 from negocios where email = ?').bind(f.email).first()) throw new Fallo('negocios_email_uq');
  // Si ya existe una cuenta con ese correo (sin negocio), se enlaza
  const u = await env.DB.prepare('select id from usuarios where email = ? and id not in (select user_id from negocios where user_id is not null)').bind(f.email).first();
  if (u) f.user_id = u.id;
  const cols = Object.keys(f);
  await env.DB.prepare(`insert into negocios (${cols.join(',')}) values (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => f[c])).run();
  return env.DB.prepare('select * from negocios where id = ?').bind(f.id).first();
}
async function actualizarNegocio(env, id, d, admin) {
  if (!admin) throw new Fallo('Solo el administrador', 403);
  const n = await env.DB.prepare('select * from negocios where id = ?').bind(id).first();
  if (!n) throw new Fallo('Ese negocio no existe', 404);
  const f = limpiarNegocio(d, false);
  if (f.email && f.email !== n.email) {
    if (await env.DB.prepare('select 1 from negocios where email = ? and id <> ?').bind(f.email, id).first()) throw new Fallo('negocios_email_uq');
    if (n.user_id) {
      if (await env.DB.prepare('select 1 from usuarios where email = ? and id <> ?').bind(f.email, n.user_id).first()) throw new Fallo('negocios_email_uq');
      await env.DB.prepare('update usuarios set email = ? where id = ?').bind(f.email, n.user_id).run();
    }
  }
  const cols = Object.keys(f);
  if (cols.length) await env.DB.prepare(`update negocios set ${cols.map((c) => c + ' = ?').join(', ')} where id = ?`).bind(...cols.map((c) => f[c]), id).run();
  if (f.estado === 'suspendido' && n.user_id) await env.DB.prepare('delete from sesiones where user_id = ?').bind(n.user_id).run();
  return env.DB.prepare('select * from negocios where id = ?').bind(id).first();
}

// ---------- funciones (rpc) ----------
const RPC = {
  async mi_cuenta(env, u) { return cuenta(env, u.id); },

  async actualizar_mi_negocio(env, u, p) {
    const nombre = limpio(p.p_nombre);
    if (!nombre) throw new Fallo('Escribe el nombre del negocio');
    const tipos = Array.isArray(p.p_tipos) ? p.p_tipos.map((t) => String(t).trim()).filter(Boolean).slice(0, 50) : [];
    const r = await env.DB.prepare('update negocios set nombre = ?, telefono = ?, rubro = ?, tipos = ? where user_id = ?')
      .bind(nombre, limpio(p.p_telefono), limpio(p.p_rubro) || 'otro', tipos.length ? JSON.stringify(tipos) : null, u.id).run();
    if (!r.meta.changes) throw new Fallo('Tu cuenta no tiene un negocio asignado');
    return null;
  },

  async registrar_pago_suscripcion(env, u, p, admin) {
    if (!admin) throw new Fallo('Solo el administrador puede registrar pagos', 403);
    const meses = Number(p.p_meses), monto = Number(p.p_monto);
    if (!(meses >= 1 && meses <= 24) || !Number.isInteger(meses)) throw new Fallo('Los meses deben ser de 1 a 24');
    if (!(monto >= 0)) throw new Fallo('El monto no es valido');
    const n = await env.DB.prepare('select * from negocios where id = ?').bind(p.p_negocio).first();
    if (!n) throw new Fallo('Ese negocio no existe');
    const fecha = fechaOk(p.p_fecha) ? p.p_fecha : hoy();
    const desde = n.pagado_hasta > hoy() ? n.pagado_hasta : hoy();
    const hasta = sumarMeses(desde, meses);
    const pasos = [
      env.DB.prepare(`update negocios set pagado_hasta = ?, estado = 'activo' where id = ?`).bind(hasta, n.id),
      env.DB.prepare('insert into pagos_suscripcion (id, negocio_id, monto, meses, fecha, metodo_pago, desde, hasta) values (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(uuid(), n.id, monto, meses, fecha, limpio(p.p_metodo), desde, hasta),
    ];
    if (monto > 0) pasos.push(env.DB.prepare(`insert into ingresos (id, user_id, tipo, concepto, monto, fecha, metodo_pago, notas) values (?, ?, 'suscripcion', ?, ?, ?, ?, ?)`)
      .bind(uuid(), u.id, 'Suscripcion NovaCore - ' + n.nombre, monto, fecha, limpio(p.p_metodo), `${meses} ${meses === 1 ? 'mes' : 'meses'}, hasta ${fmt(hasta)}`));
    await env.DB.batch(pasos);
    return hasta;
  },

  // El administrador le pone una clave temporal a un negocio que olvidó la suya
  async clave_temporal(env, u, p, admin) {
    if (!admin) throw new Fallo('Solo el administrador', 403);
    const n = await env.DB.prepare('select * from negocios where id = ?').bind(p.p_negocio).first();
    if (!n || !n.user_id) throw new Fallo('Ese negocio todavía no activó su cuenta');
    const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
    const azar = crypto.getRandomValues(new Uint8Array(8));
    const clave = [...azar].map((b) => letras[b % letras.length]).join('');
    const sal = aleatorio(16);
    await env.DB.batch([
      env.DB.prepare('update usuarios set clave = ?, sal = ? where id = ?').bind(await hashClave(clave, sal), sal, n.user_id),
      env.DB.prepare('delete from sesiones where user_id = ?').bind(n.user_id),
      env.DB.prepare('delete from intentos where email = ?').bind(n.email),
    ]);
    return clave;
  },
};

// ---------- rutas ----------
async function manejar(req, env) {
  const url = new URL(req.url);
  const ruta = url.pathname.replace(/\/+$/, '');
  const body = ['POST', 'PATCH'].includes(req.method) ? await req.json().catch(() => ({})) : {};

  if (ruta === '/api/salud') return { ok: true, hoy: hoy() };
  if (ruta === '/api/login' && req.method === 'POST') return login(env, body);
  if (ruta === '/api/signup' && req.method === 'POST') return signup(env, body);

  const u = await usuarioDeToken(env, req);
  if (!u) throw new Fallo('SESION_VENCIDA', 401);

  if (ruta === '/api/yo') return { user: { id: u.id, email: u.email } };
  if (ruta === '/api/logout' && req.method === 'POST') { await env.DB.prepare('delete from sesiones where token = ?').bind(u.tokenHash).run(); return { ok: true }; }
  if (ruta === '/api/clave' && req.method === 'POST') {
    const clave = String(body.password || '');
    if (clave.length < 6) throw new Fallo('Password should be at least 6 characters');
    const sal = aleatorio(16);
    await env.DB.batch([
      env.DB.prepare('update usuarios set clave = ?, sal = ? where id = ?').bind(await hashClave(clave, sal), sal, u.id),
      env.DB.prepare('delete from sesiones where user_id = ? and token <> ?').bind(u.id, u.tokenHash),
    ]);
    return { user: { id: u.id, email: u.email } };
  }

  const admin = await esAdmin(env, u.id);

  let m = /^\/api\/rpc\/([a-z_]+)$/.exec(ruta);
  if (m && req.method === 'POST') {
    const fn = RPC[m[1]];
    if (!fn) throw new Fallo('Función desconocida', 404);
    if (m[1] !== 'mi_cuenta' && !(await cuenta(env, u.id)).activa) throw new Fallo('Tu suscripción no está activa', 403);
    return fn(env, u, body, admin);
  }

  m = /^\/api\/datos\/([a-z_]+)(?:\/([0-9a-f-]{36}))?$/.exec(ruta);
  if (m) {
    const [, tabla, id] = m;
    if (!admin && !(await cuenta(env, u.id)).activa) throw new Fallo('Tu suscripción no está activa', 403);
    if (req.method === 'GET' && !id) return leer(env, tabla, u.id, admin);
    if (req.method === 'POST' && !id) return insertar(env, tabla, body, u.id, admin);
    if (req.method === 'PATCH' && id) return actualizar(env, tabla, id, body, u.id, admin);
    if (req.method === 'DELETE' && id) { await borrar(env, tabla, id, u.id, admin); return { ok: true }; }
  }
  throw new Fallo('No existe', 404);
}

export default {
  async fetch(req, env) {
    const h = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    try {
      const data = await manejar(req, env);
      return json({ data }, 200, h);
    } catch (e) {
      const status = e instanceof Fallo ? e.status : 500;
      if (status === 500) console.error(e);
      return json({ error: { message: status === 500 ? 'Error del servidor. Intenta de nuevo.' : e.message } }, status, h);
    }
  },
  // Limpieza diaria de sesiones vencidas y bloqueos viejos
  async scheduled(_ev, env) {
    await env.DB.batch([
      env.DB.prepare('delete from sesiones where expira < ?').bind(Date.now()),
      env.DB.prepare('delete from intentos where hasta > 0 and hasta < ?').bind(Date.now() - 86400000),
    ]);
  },
};
