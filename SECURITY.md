# Seguridad de B'ONE

## Revisión OWASP Top 10 (2021)

| Riesgo | Qué hay | Qué falta |
|---|---|---|
| A01 Control de acceso | RLS en todas las tablas; cada cliente ve solo lo suyo; escritura de pedidos solo por funciones; admin exige rol + MFA (`aal2`) en la base | — |
| A02 Criptografía | HTTPS + HSTS; contraseñas con bcrypt (Supabase Auth) | — |
| A03 Inyección | Consultas parametrizadas; `search_path` fijo; React escapa el HTML; correos escapados; CSP sin scripts externos ni en línea | — |
| A04 Diseño inseguro | Precio, descuento y stock en servidor; bloqueo contra sobreventa; clave de idempotencia; máximo 5 pedidos por hora y 5 pendientes por cliente | CAPTCHA |
| A05 Configuración | Permisos explícitos; cabeceras de seguridad; imágenes sin SVG, máximo 5 MB | Site URL, SMTP y política de contraseñas en Supabase |
| A06 Componentes | Pocas dependencias, `package-lock.json`, `npm audit` en CI, Dependabot semanal | — |
| A07 Autenticación | Correo verificado; límites de intentos de Supabase; mensajes que no revelan cuentas; PKCE | CAPTCHA y contraseñas filtradas |
| A08 Integridad | Webhook con HMAC-SHA256 y vencimiento de 5 minutos; avisos únicos por evento | Proteger la rama `main` |
| A09 Registro | `audit_log` (quién, qué y cuándo, sin datos personales); estado de cada aviso en el panel | Alertas automáticas |
| A10 SSRF | La función solo llama a Resend y Meta; ninguna URL viene del usuario | — |

## Decisiones que conviene conocer

- **CORS:** la API de Supabase responde a cualquier origen y eso no se puede restringir. La protección real es RLS más el token de cada usuario. La función de avisos no habilita CORS.
- **CSRF:** la sesión viaja en una cabecera, no en cookies, así que otro sitio no puede usarla. A cambio vive en `localStorage`; por eso la CSP es estricta.
- **Clave publicable:** es pública por diseño. La `service_role` nunca sale de Supabase.
- **Secreto del webhook:** se genera y guarda en Supabase Vault; nadie necesita copiarlo.

## Copias de seguridad

`scripts/backup.sh` crea una copia cifrada de la base. No incluye las fotos de Storage. **Aún no se ha ejecutado ni restaurado contra este proyecto.** Una copia cuenta como probada solo después de restaurarla en un proyecto de Supabase aparte y revisar pedidos y productos.

## Reportar un problema

Escribe en privado al dueño del repositorio; no abras un issue público.
