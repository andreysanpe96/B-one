# B'ONE

Tienda online con secciones por marca, inventario por talla y color, y pedidos que el dueño aprueba. Sin pagos en línea.

React + TypeScript (Vite) en Vercel · Supabase (Postgres, Auth, Storage, Edge Functions).

## Desarrollo

```bash
cp .env.example .env.local   # completa los dos valores públicos
npm install
npm run dev
npm test && npm run build
```

## Cómo está organizado

- `supabase/migrations`: tablas, permisos (RLS) y funciones. **Los precios, descuentos, stock y estados se calculan aquí.**
- `supabase/functions/notify`: envía correos y WhatsApp. Solo acepta llamadas firmadas por la base.
- `supabase/tests/seguridad.sql`: pruebas de permisos y pedidos.
- `src/pages`: tienda. `src/pages/admin`: panel.

## Puesta en marcha

1. **Supabase > Authentication > URL Configuration:** en Site URL pon el dominio de la tienda; en Redirect URLs agrega `https://TU-DOMINIO/**`.
2. **Supabase > Authentication > SMTP:** configura un SMTP propio (por ejemplo, Resend). Sin esto los clientes no reciben el correo de activación.
3. **Supabase > Authentication:** contraseña mínima de 10 caracteres; activa CAPTCHA y protección de contraseñas filtradas si tu plan lo permite. (CAPTCHA requiere además agregar el widget a los formularios.)
4. **Crear el administrador:** regístrate en la tienda, confirma tu correo y ejecuta en el SQL Editor:
   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'admin' from auth.users where email = 'TU-CORREO' and email_confirmed_at is not null;
   ```
   Al entrar a `/admin` configurarás la verificación en dos pasos.
5. **Supabase > Edge Functions > Secrets:**
   - Correo: `RESEND_API_KEY`, `EMAIL_FROM` (`B'ONE <pedidos@tu-dominio>`), `SITE_URL` (sin `/` final).
   - WhatsApp: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEMPLATE`, y si hace falta `WHATSAPP_LANG` y `WHATSAPP_API_VERSION`.
6. **Plantilla de WhatsApp** (categoría Utilidad) con cuatro variables: `{{1}} en B'ONE: #{{2}}, de {{3}}, por {{4}}. Revísalo en el panel.`
7. **Panel > Ajustes:** contactos, envío y datos legales.

En una base nueva, tras las migraciones, registra la dirección de los avisos:

```sql
insert into private.app_config values ('notify_url', 'https://TU-PROYECTO.supabase.co/functions/v1/notify');
```

y despliega `notify` con `--no-verify-jwt` (valida su propia firma). Cambia también el dominio de Supabase en `vercel.json` y `public/_headers`.

## Publicar en Cloudflare Pages

El plan gratuito de Vercel no permite uso comercial. Cloudflare Pages sirve la misma web:

1. En Cloudflare, crea un proyecto de **Pages** conectado a este repositorio (rama `main`).
2. Framework: ninguno. Build command: `npm run build`. Output directory: `dist`.
3. Variables: `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (los mismos valores de Vercel).
4. Con la nueva dirección, actualiza Site URL y Redirect URLs en Supabase Auth y el secreto `SITE_URL`.
5. Comprueba la web nueva y después elimina el proyecto de Vercel.

Las cabeceras de seguridad están en `public/_headers`. No agregues un `404.html`: sin él, Pages entrega la aplicación en todas las rutas.

Seguridad y pendientes: [SECURITY.md](SECURITY.md).
