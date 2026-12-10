// NovaCore - conexión con la API de Cloudflare (reemplaza a supabase-js).
// Ofrece la misma forma que usaba app.js: sb.auth.*, sb.from(tabla)..., sb.rpc(...)
(function () {
  const CLAVE = 'novacore_sesion';

  function createClient(baseUrl) {
    const BASE = String(baseUrl || '').replace(/\/+$/, '');
    let sesion = null;
    try { sesion = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) {}
    const oyentes = [];
    const avisar = (evento) => oyentes.forEach((f) => { try { f(evento, sesion); } catch (e) { console.error(e); } });
    const guardar = (s) => { sesion = s; try { s ? localStorage.setItem(CLAVE, JSON.stringify(s)) : localStorage.removeItem(CLAVE); } catch (e) {} };

    async function pedir(metodo, ruta, body) {
      const headers = { 'Content-Type': 'application/json' };
      if (sesion?.access_token) headers.Authorization = 'Bearer ' + sesion.access_token;
      let res;
      try {
        res = await fetch(BASE + ruta, { method: metodo, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      } catch (e) {
        return { data: null, error: { message: navigator.onLine === false ? 'No hay internet. Revisa tu conexión.' : 'No se pudo conectar con el servidor. Intenta de nuevo.' } };
      }
      const j = await res.json().catch(() => ({ error: { message: 'Respuesta no válida del servidor' } }));
      if (res.status === 401 && sesion && ruta !== '/api/login') { guardar(null); setTimeout(() => avisar('SIGNED_OUT'), 0); }
      return j.error ? { data: null, error: j.error } : { data: j.data, error: null };
    }

    const entrar = (r) => {
      if (r.error) return { data: { user: null, session: null }, error: r.error };
      guardar({ access_token: r.data.token, user: r.data.user });
      setTimeout(() => avisar('SIGNED_IN'), 0);
      return { data: { user: sesion.user, session: sesion }, error: null };
    };

    const auth = {
      onAuthStateChange(fn) {
        oyentes.push(fn);
        // Revisa si la sesión guardada sigue valiendo
        setTimeout(async () => {
          if (!sesion) return fn('INITIAL_SESSION', null);
          const r = await pedir('GET', '/api/yo');
          if (r.error && sesion) {
            // Sin internet: se mantiene la sesión; si el servidor la rechazó, ya se avisó SIGNED_OUT
            if (!/SESION_VENCIDA/.test(r.error.message)) return fn('INITIAL_SESSION', sesion);
            return;
          }
          if (r.data) { sesion.user = r.data.user; guardar(sesion); }
          fn('INITIAL_SESSION', sesion);
        }, 0);
        return { data: { subscription: { unsubscribe() { const i = oyentes.indexOf(fn); if (i >= 0) oyentes.splice(i, 1); } } } };
      },
      async signInWithPassword({ email, password }) { return entrar(await pedir('POST', '/api/login', { email, password })); },
      async signUp({ email, password }) { return entrar(await pedir('POST', '/api/signup', { email, password })); },
      async updateUser({ password }) {
        const r = await pedir('POST', '/api/clave', { password });
        return r.error ? { data: null, error: r.error } : { data: { user: r.data.user }, error: null };
      },
      async signOut() {
        if (sesion) await pedir('POST', '/api/logout', {});
        guardar(null);
        avisar('SIGNED_OUT');
        return { error: null };
      },
      async getSession() { return { data: { session: sesion }, error: null }; },
    };

    // Consulta encadenable: from('x').select('*').order(...)  /  insert(d).select().single()  /  update(d).eq('id', id)  /  delete().eq('id', id)
    function from(tabla) {
      const q = { accion: 'select', datos: null, id: null, ordenes: [], uno: false };
      const api = {
        select() { if (q.accion !== 'insert' && q.accion !== 'update') q.accion = 'select'; return api; },
        insert(d) { q.accion = 'insert'; q.datos = d; return api; },
        update(d) { q.accion = 'update'; q.datos = d; return api; },
        delete() { q.accion = 'delete'; return api; },
        eq(col, val) { if (col === 'id') q.id = val; return api; },
        order(col, op) { q.ordenes.push([col, !op || op.ascending !== false]); return api; },
        single() { q.uno = true; return api; },
        maybeSingle() { q.uno = true; return api; },
        then(ok, mal) { return ejecutar().then(ok, mal); },
      };
      async function ejecutar() {
        const ruta = '/api/datos/' + tabla + (q.id ? '/' + q.id : '');
        if (q.accion === 'select') {
          const r = await pedir('GET', ruta);
          if (r.error) return r;
          let filas = r.data || [];
          if (q.ordenes.length) {
            filas = filas.slice().sort((a, b) => {
              for (const [c, asc] of q.ordenes) {
                const x = a[c] ?? '', y = b[c] ?? '';
                const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es', { sensitivity: 'base' });
                if (cmp) return asc ? cmp : -cmp;
              }
              return 0;
            });
          }
          return { data: q.uno ? filas[0] || null : filas, error: null };
        }
        if (q.accion === 'insert') return pedir('POST', ruta, q.datos);
        if (q.accion === 'update') return pedir('PATCH', ruta, q.datos);
        if (q.accion === 'delete') return pedir('DELETE', ruta);
      }
      return api;
    }

    return { auth, from, rpc: (fn, params) => pedir('POST', '/api/rpc/' + fn, params || {}) };
  }

  window.supabase = { createClient };
})();
