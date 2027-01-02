# Guía de Despliegue en Producción — OrbitCRM (Vercel + Supabase)

> **Documentación Técnica de Infraestructura y DevOps**  
> Preparado para despliegue público en Vercel conectado a Supabase Producción (`kgrfhfwtcanthrymmvkb`).

---

## 1. Arquitectura de Despliegue

OrbitCRM es una aplicación Web SPA (Single Page Application) desacoplada:

```
┌─────────────────────────────────────────────────────────────┐
│                    Navegador del Usuario                    │
└──────────────┬──────────────────────────────┬───────────────┘
               │ (1) Carga SPA (HTML/JS/CSS)  │ (2) HTTPS REST / Realtime (anon key)
               ▼                              ▼
┌──────────────────────────────┐ ┌─────────────────────────────┐
│         Vercel CDN           │ │     Supabase Producción     │
│   (Hosting Frontend / Vite)  │ │   (PostgreSQL + Auth + RLS) │
└──────────────────────────────┘ └──────────────┬──────────────┘
                                                │ (3) Webhooks (Service Role Key / DB Trigger)
                                                ▼
                                 ┌─────────────────────────────┐
                                 │   n8n Automation Cloud      │
                                 │ (AI Lead Scoring / Risk)    │
                                 └─────────────────────────────┘
```

1. **Frontend (Vercel CDN):** Servidor estático global. Compilado con Vite (`npm run build`), genera assets optimizados en `/dist`.
2. **Backend / Base de Datos (Supabase Cloud):** Gestiona Autenticación (JWT), Base de Datos PostgreSQL y Reglas de Seguridad a Nivel de Fila (RLS).
3. **Automatizaciones (n8n):** Orquestador de flujos IA (Gemini). Se comunica mediante Service Role Key desde el backend seguro de n8n, nunca desde el navegador.

---

## 2. Variables de Entorno Requeridas en Vercel

En Vite, solo las variables que comienzan con el prefijo `VITE_` son embebidas en el código JavaScript final que descarga el usuario.

### Configuración en Vercel Dashboard (`Settings` -> `Environment Variables`):

| Variable | Descripción / Valor | Alcance en Producción |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://kgrfhfwtcanthrymmvkb.supabase.co` | Production, Preview |
| `VITE_SUPABASE_ANON_KEY` | *(Anon Key pública de tu proyecto Supabase)* | Production, Preview |
| `VITE_N8N_PUBLIC_URL` | *(Opcional)* Dominio público de n8n; solo se muestra en Integraciones | Production, Preview |

> ⚠️ **DIRECTIVA DE SEGURIDAD CRÍTICA:**  
> Si en Vercel existe `VITE_N8N_WEBHOOK_SECRET`, elimínala: el código ya no la usa y el prefijo `VITE_` la dejaría expuesta en el navegador si alguien vuelve a leerla.  
> **NUNCA** agregues `SUPABASE_SERVICE_ROLE_KEY` ni `VITE_SUPABASE_SERVICE_ROLE_KEY` en Vercel. La Service Role Key omite por completo todas las políticas RLS de Supabase. Si esa clave llega al navegador, cualquier usuario podría leer o borrar toda la base de datos.

---

## 3. Configuración de Enrutamiento SPA (`vercel.json`)

Vue Router utiliza `history mode` para proporcionar URLs limpias (ej. `/leads`, `/deals`, `/settings`). 

Cuando un usuario entra a `https://orbit-crm.vercel.app/` y navega, el navegador no refresca la página. Pero si el usuario recarga la ventana estando en `/deals`, Vercel buscará un archivo físico `/deals` y devolverá un error `404 Not Found`.

Para resolver esto, el repositorio incluye un archivo [`vercel.json`](./vercel.json) en la raíz:

```json
{
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```
*Explicación DevOps:* Esta regla instruye a Vercel a redirigir internamente todas las peticiones de rutas al `index.html`, permitiendo que Vue Router capture la URL en el cliente y renderice la vista adecuada.

---

## 4. Estado de Migraciones en Supabase Producción

Se verificó el estado de la base de datos remota de producción (`kgrfhfwtcanthrymmvkb`) mediante Supabase CLI (`supabase migration list`):

- **Todas las 5 migraciones están 100% aplicadas en Producción:**
  1. `20260705054055_remote_schema.sql` (Esquema base)
  2. `20260717145600_fix_privilege_escalation_and_search_path.sql` (Fix F-SEC-01 y F-SEC-02)
  3. `20260720172956_remove_jwt_role_fallback.sql` (Fix F-SEC-03)
  4. `20260722115547_migrate_cotizaciones_to_quotes.sql` (Modelo canónico de cotizaciones)
  5. `20260727000000_security_fixes_sec_vuln_01_02_04.sql` (Fixes RLS de automations, leads/deals reasignación admin y webhook dinámico)

*Resultado (al 27-07-2026):* esas 5 migraciones estaban aplicadas.

### Pendientes de aplicar

| Migración | Qué hace | Urgencia |
|---|---|---|
| `20261224000000_fix_role_escalation_and_integrity.sql` | Impide que un vendedor se ascienda a admin; corrige correlativo de cotizaciones, permisos de admin, `updated_at`, Realtime y última ejecución de agentes | **Alta** |
| `20261224000100_deal_activity_history.sql` | Registra cada cambio de etapa y cuenta las llamadas y notas como movimiento del negocio | Normal |
| `20261224000200_register_create_lead_agent.sql` | Crea la fila que necesitan los logs de `sub_create_lead` | Antes de reimportar ese workflow |
| `20270102000000_crm_totals_view.sql` | Crea la vista con los totales del dashboard y de Ventas | **Antes de publicar el frontend** |

Pasos: `npm run test:db`, respaldo, `supabase db push --yes`, y repetir la verificación de la sección 6.
Aplica las migraciones antes de publicar el frontend: sin la vista `crm_totals`, Dashboard y Ventas
muestran un error en vez de totales. Es a propósito, porque un total incompleto parece correcto.

### Publicar el demo

`npm run build:demo` genera `dist-demo/`, un sitio estático sin backend. En Vercel puede ser un
segundo proyecto sobre el mismo repositorio, con Build Command `npm run build:demo`, Output
Directory `dist-demo` y sin variables de entorno.

---

## 5. Guía Paso a Paso para Despliegue en la UI de Vercel

### Paso 1: Iniciar Sesión en Vercel
1. Ingresa a [https://vercel.com](https://vercel.com) e inicia sesión con tu cuenta de **GitHub**.

### Paso 2: Importar el Repositorio
1. En el Dashboard de Vercel, haz clic en el botón **"Add New..."** -> **"Project"**.
2. Selecciona tu repositorio de GitHub: `bayroon10/ORBIT-CRM-AGENTS`.
3. Haz clic en **"Import"**.

### Paso 3: Configurar el Proyecto (Configure Project)
1. **Project Name:** `orbit-crm` (o el nombre que prefieras).
2. **Framework Preset:** Selecciona **Vite** (Vercel lo detectará automáticamente).
   En `Settings` → `General` → `Node.js Version` usa 22 o superior: Vite 8 no compila con Node 18.
3. **Root Directory:** `./` (dejar por defecto).
4. **Build and Output Settings:** Dejar por defecto:
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Install Command: `npm install`

### Paso 4: Cargar Variables de Entorno (Environment Variables)
Despliega la sección **Environment Variables** e ingresa las siguientes llaves:

1. `VITE_SUPABASE_URL` = `https://kgrfhfwtcanthrymmvkb.supabase.co`
2. `VITE_SUPABASE_ANON_KEY` = `<TU_SUPABASE_ANON_KEY_DE_PRODUCCION>`
3. `VITE_N8N_PUBLIC_URL` = `<DOMINIO_PUBLICO_DE_N8N>` *(opcional)*

### Paso 5: Desplegar
1. Haz clic en el botón **"Deploy"**.
2. Vercel clonará el repositorio, ejecutará `npm install`, compilará con `npm run build` e instalará los assets en su CDN global.
3. En menos de 1 minuto obtendrás la URL pública oficial (ej. `https://orbit-crm.vercel.app`).

---

## 6. Lista de Verificación Post-Despliegue (QA Smoke Test)

Una vez completado el despliegue, verifica los siguientes puntos en la URL de producción:

- [ ] **Auth Check:** Ingresa a `/login` e inicia sesión con un usuario de prueba de producción.
- [ ] **SPA Router Check:** Navega a `/leads`, luego presiona `F5` (Refresh) en el navegador. Verifica que la página cargue directamente sin dar error 404.
- [ ] **RLS Check:** Verifica que un vendedor solo vea sus leads y que las vistas respeten los permisos.
- [ ] **HTTPS Certificate:** Confirma que el dominio entregado por Vercel posea un certificado SSL/TLS válido.
