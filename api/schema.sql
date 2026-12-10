-- D.E.K NovaCore - base de datos en Cloudflare D1 (SQLite)
-- Crear/actualizar:  npx wrangler d1 execute dek-novacore --remote --file=schema.sql
-- Se puede correr varias veces: no borra datos.

create table if not exists usuarios (
  id          text primary key,
  email       text not null unique,
  clave       text not null,           -- PBKDF2-SHA256 (hex)
  sal         text not null,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists sesiones (
  token       text primary key,        -- SHA-256 del token (el token real solo lo tiene el aparato)
  user_id     text not null references usuarios(id) on delete cascade,
  expira      integer not null,        -- milisegundos
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists sesiones_user_idx on sesiones (user_id);

create table if not exists intentos (
  email       text primary key,
  fallos      integer not null default 0,
  hasta       integer not null default 0
);

create table if not exists admins (
  user_id     text primary key references usuarios(id) on delete cascade,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists negocios (
  id              text primary key,
  user_id         text unique references usuarios(id) on delete set null,
  email           text not null unique,
  nombre          text not null,
  contacto        text,
  telefono        text,
  rubro           text not null default 'otro',
  tipos           text,                -- JSON: ["Trabajo", ...]
  precio_mensual  real not null default 20,
  estado          text not null default 'activo' check (estado in ('activo','suspendido')),
  pagado_hasta    text not null,
  notas           text,
  created_at      text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists pagos_suscripcion (
  id           text primary key,
  negocio_id   text not null references negocios(id) on delete cascade,
  monto        real not null,
  meses        integer not null,
  fecha        text not null,
  metodo_pago  text,
  desde        text not null,
  hasta        text not null,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists pagos_sus_neg_idx on pagos_suscripcion (negocio_id, fecha desc);

create table if not exists clientes (
  id          text primary key,
  user_id     text not null,
  nombre      text not null,
  empresa     text,
  email       text,
  telefono    text,
  notas       text,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists proyectos (
  id             text primary key,
  user_id        text not null,
  cliente_id     text,
  nombre         text not null,
  descripcion    text,
  tipo           text,
  estado         text not null default 'en_progreso',
  precio_total   real not null default 0,
  fecha_inicio   text,
  fecha_entrega  text,
  created_at     text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists ingresos (
  id           text primary key,
  user_id      text not null,
  proyecto_id  text,
  cliente_id   text,
  tipo         text not null default 'abono',
  concepto     text not null,
  monto        real not null,
  fecha        text not null,
  metodo_pago  text,
  notas        text,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists gastos (
  id           text primary key,
  user_id      text not null,
  proyecto_id  text,
  categoria    text not null default 'otros',
  concepto     text not null,
  monto        real not null,
  fecha        text not null,
  metodo_pago  text,
  notas        text,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create index if not exists clientes_user_idx  on clientes  (user_id);
create index if not exists proyectos_user_idx on proyectos (user_id);
create index if not exists ingresos_user_idx  on ingresos  (user_id, fecha desc);
create index if not exists ingresos_proy_idx  on ingresos  (proyecto_id);
create index if not exists gastos_user_idx    on gastos    (user_id, fecha desc);
create index if not exists gastos_proy_idx    on gastos    (proyecto_id);
