# Cómo subir NovaCore a la Play Store

NovaCore ya es una app instalable (PWA). Para la Play Store se "envuelve" en un paquete de Android
(TWA). La app de la tienda abre tu web, así que **cada cambio que subas a Vercel llega solo**:
no hay que volver a subir nada a Google salvo que cambie el ícono o el nombre.

En esta carpeta ya está todo lo que pide la ficha:
- `icono-512.png`: ícono de la app (512×512)
- `banner-1024x500.png`: gráfico destacado
- `capturas/`: 6 capturas de celular (1080×1920), hechas con datos de ejemplo
- Términos y condiciones: https://dek-novacore-xi.vercel.app/terminos.html
- Política de privacidad: https://dek-novacore-xi.vercel.app/privacidad.html
- Borrar la cuenta: https://dek-novacore-xi.vercel.app/eliminar-cuenta.html

---

## Paso 1: crear la cuenta de desarrollador (lo haces tú, una sola vez)
1. Entra a https://play.google.com/console y regístrate.
2. Elige cuenta **Personal**, paga **$25** (una sola vez) y verifica tu identidad (cédula/pasaporte).
3. Google puede tardar unos días en aprobarla.

> IMPORTANTE (cuentas personales nuevas): antes de publicar para todos, Google exige una
> **prueba cerrada con al menos 12 personas durante 14 días seguidos**. Pide a 12 conocidos
> o clientes un correo de Gmail para invitarlos.

## Paso 2: crear el paquete de Android (gratis, ~5 minutos)
1. Entra a https://www.pwabuilder.com
2. Pega: `https://dek-novacore-xi.vercel.app` y toca **Start**.
3. Toca **Package For Stores**, luego **Android** y luego **Generate Package**.
   - Package ID: `app.vercel.dek_novacore` (o el que te sugiera; anótalo).
   - App name: `NovaCore` · Launcher name: `NovaCore`
   - Signing key: **Create new** (deja que lo genere).
4. Descarga el .zip. Adentro vienen:
   - `*.aab` es el archivo que se sube a Google.
   - `signing.keystore` + `signing-key-info.txt` son la LLAVE de tu app.
     **Guárdalos en un lugar seguro (y una copia en la nube). Si los pierdes no podrás actualizar la app.**
   - `assetlinks.json` va en el Paso 3.

## Paso 3: conectar la app con la web (me lo pasas y lo hago yo)
Mándame el archivo `assetlinks.json` del .zip. Lo pongo en
`https://dek-novacore-xi.vercel.app/.well-known/assetlinks.json`.
Sin esto la app abre con una barra de navegador arriba; con esto se ve como app normal.

> Si en Play Console activas "Firma de apps de Google Play" (viene activada), Google te da OTRA
> huella SHA-256 en *Configuración → Integridad de la app*. También hay que agregarla al
> assetlinks.json. Mándamela y la agrego.

## Paso 4: llenar la ficha en Play Console
**Crear app:** nombre `NovaCore`, idioma Español (Latinoamérica), App, **Gratis**.
Que sea "gratis" en la tienda está bien: el cobro de la mensualidad lo haces tú aparte
(Yappy/transferencia), porque la app es para negocios que ya contrataron contigo.

**Descripción breve (máx. 80 caracteres):**
> Controla tus trabajos, abonos, gastos y ganancias de tu negocio en un solo lugar.

**Descripción completa:**
> NovaCore es la app para negocios que trabajan por encargo y cobran por abonos: talleres,
> construcción, diseño, eventos, repostería, costura, belleza, clases, limpieza, transporte,
> reparación de celulares y más.
>
> • Registra tus trabajos o pedidos con su precio y mira cuánto te han pagado y cuánto te deben.
> • Anota cada abono, anticipo o pago completo en segundos.
> • Lleva tus gastos y conoce tu ganancia real de cada mes.
> • Directorio de clientes con lo que te han pagado y lo que te deben.
> • Reportes por fechas y exportación a Excel.
> • Funciona en celular y computadora, con modo claro y oscuro.
> • Tus datos están seguros en la nube: cada negocio solo ve su información.
>
> Para usar NovaCore necesitas una cuenta activa. Escríbenos por WhatsApp para activarla.

**Categoría:** Empresa (Business) · **Correo de contacto:** el tuyo.

**Contenido de la app (formularios obligatorios):**
- Política de privacidad: `https://dek-novacore-xi.vercel.app/privacidad.html`
- Acceso a la app: "Toda o parte de la funcionalidad está restringida" y crea un **usuario de
  prueba** para Google (correo + contraseña de un negocio de prueba en Negocios).
- Anuncios: **No** contiene anuncios.
- Clasificación de contenido: responde el cuestionario (todo "No"); saldrá para todo público.
- Público objetivo: **18 años o más**.
- Seguridad de los datos:
  - ¿Recopila datos? **Sí**: Correo electrónico (cuenta), Nombre y teléfono (de los clientes que
    registra el negocio) e Información financiera ("Otra información financiera": ingresos y gastos).
  - Uso: **Funcionalidad de la app** y **Administración de la cuenta**. No se comparten con terceros.
  - Cifrados en tránsito: **Sí**. El usuario puede pedir que se borren: **Sí**, con este enlace:
    `https://dek-novacore-xi.vercel.app/eliminar-cuenta.html`
- App de gobierno / finanzas: **No** es app financiera regulada (no presta, no invierte, no mueve dinero).

## Paso 5: subir y probar
1. **Pruebas → Prueba cerrada**: crea una versión y sube el `.aab`.
2. Agrega los 12 correos de los testers y mándales el enlace de la prueba.
3. Espera los **14 días** con los 12 testers.
4. Después: **Producción → Crear versión** con el mismo .aab, y envía a revisión
   (Google tarda de unas horas a unos días).

## Para iPhone (App Store)
Apple cobra **$99 al año** y es más estricta con las apps que solo abren una web.
Por ahora lo mejor en iPhone es instalarla desde Safari (Compartir y luego "Agregar a pantalla de
inicio"). El botón "Instalar app" de NovaCore ya le explica los pasos al cliente.
