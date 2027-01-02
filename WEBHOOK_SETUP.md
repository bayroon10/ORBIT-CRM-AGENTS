# 🚀 Arquitectura de Automatización: Lead Qualifier Webhook

Este documento expone la topología de la integración y el flujo de datos para el ecosistema de automatización basado en n8n v1.72.0, ngrok y Supabase. Esta pieza de ingeniería establece un pipeline reactivo y en tiempo real para la calificación inteligente de prospectos comerciales mediante Inteligencia Artificial.

## 1. Arquitectura del Sistema

El pipeline de procesamiento opera mediante una arquitectura orientada a eventos impulsada por Webhooks nativos de base de datos. El ciclo de vida de la información sigue este flujo inmutable:

1. **Supabase Insert**: La creación de un nuevo registro en la tabla `leads` gatilla instantáneamente el webhook de base de datos.
2. **ngrok Tunnel**: El payload viaja de forma segura hacia el túnel estático de ngrok, el cual enlaza el entorno público con el stack local de Docker de manera persistente.
3. **n8n Lead Qualifier Agent**: El nodo de entrada (Webhook Node) del contenedor de n8n intercepta el flujo e inicializa la secuencia de automatización.
4. **Gemini AI**: Un nodo de inteligencia artificial orquesta una consulta a Google Gemini, suministrándole el contexto del prospecto para analizar su intención y calcular un *AI Score* estandarizado.
5. **Supabase PATCH**: Finalmente, n8n emite una petición HTTP PATCH de vuelta hacia la API REST de Supabase, actualizando el registro original con la puntuación y comentarios enriquecidos generados por la IA.

---

## 2. Ficha Técnica de Red

A continuación se detallan los parámetros operativos y de seguridad del entorno productivo:

- **Dominio Estático ngrok**: `<tu-dominio>.ngrok-free.app`
- **Endpoint de Producción n8n**: `https://<tu-dominio>.ngrok-free.app/webhook/lead-qualifier`
- **Autenticación**: los webhooks de `orchestrator.json` exigen un encabezado secreto (`headerAuth`). Sin él, n8n responde 403 y el flujo no se ejecuta.

> **Por qué es obligatorio.** `/chat` consulta Supabase con `service_role`, que omite RLS. Sin autenticación, cualquiera que conozca el dominio podría preguntar por los datos del CRM.
>
> **No publiques el dominio del túnel.** Un dominio que ya estuvo en el historial de git se considera conocido: lo que protege es el secreto, no la dirección.

### Activar la autenticación sin cortar el servicio

1. En n8n, crea una credencial **Header Auth** llamada `Orbit Webhook Secret`: Name `X-Webhook-Secret`, Value un valor aleatorio largo (`openssl rand -hex 32`).
2. Agrega ese mismo encabezado en todo lo que llame al webhook: la Edge Function `quick-processor` (como secreto de Supabase, nunca con prefijo `VITE_`) y el Database Webhook de la sección 3.
3. Importa `orchestrator.json`, asigna la credencial en los dos nodos Webhook y activa el flujo.
4. Comprueba que una llamada sin encabezado devuelve 403 y que calificar un lead desde la app sigue funcionando.

---

## 3. Pasos de Réplica (Configuración en Supabase)

Para restaurar o replicar este disparador de datos directamente desde la interfaz de Supabase, ejecute el siguiente procedimiento estándar:

1. **Acceso**: Ingrese al panel administrativo del proyecto en Supabase y navegue hacia la sección **Database** > **Webhooks**.
2. **Creación**: Presione **Create a new Webhook** y defina los parámetros base:
   - **Name**: (ej. `Trigger AI Lead Qualifier`).
   - **Table**: Seleccione la tabla `leads`.
   - **Events**: Marque exclusivamente la casilla **Insert**.
3. **Configuración del Destino (HTTP Request)**:
   - **Method**: Defina el verbo `POST`.
   - **URL**: Ingrese la ruta de producción exacta (`https://<tu-dominio>.ngrok-free.app/webhook/lead-qualifier`).
4. **Cabeceras HTTP (Headers)**:
   - Asegúrese de incluir el header `Content-Type: application/json`.
   - Agregue `X-Webhook-Secret` con el valor de la credencial de n8n (paso obligatorio, ver sección 2).
5. **Despliegue**: Presione **Save webhook** para activar la transmisión en tiempo real hacia n8n.
