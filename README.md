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
- `supabase/tests`: pruebas de permisos, pedidos y productos.
- `save_product` guarda datos, fotos y tallas en una sola operación; `edit_order` cambia pedidos por aprobar.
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
   Al entrar al panel (su dirección está en `src/lib/paths.ts`) configurarás la verificación en dos pasos.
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

## Ingreso con Google o Facebook

Cada botón aparece solo cuando ese acceso está activado en Supabase. Para Google:

1. En Google Cloud > Google Auth Platform, crea un cliente OAuth de tipo **Aplicación web** y publica la aplicación.
2. URI de redirección autorizada: `https://TU-PROYECTO.supabase.co/auth/v1/callback`.
3. En Supabase > Authentication > Sign In / Providers > Google, pega el Client ID y el Client Secret y actívalo.

Quien entra con Google acepta los documentos legales en una pantalla aparte (`ConsentGate`).

## Publicar en Cloudflare

El plan gratuito de Vercel no permite uso comercial. Cloudflare Workers sirve la misma web estática (`wrangler.jsonc`):

1. En Cloudflare > Workers & Pages, conecta este repositorio (rama `main`) con el nombre `b-one`.
2. Build command: `npm run build`. Deploy command: `npx wrangler deploy`.
3. En Advanced settings, agrega como variables **de compilación** `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`.
4. Con la nueva dirección, actualiza Site URL y Redirect URLs en Supabase Auth y el secreto `SITE_URL`.
5. Comprueba la web nueva y después elimina el proyecto de Vercel.

Las cabeceras de seguridad están en `public/_headers`.

Seguridad y pendientes: [SECURITY.md](SECURITY.md).
