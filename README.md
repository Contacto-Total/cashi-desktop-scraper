# cashi-desktop-scraper ⚠️ DEPRECADO (2026-05-14)

> **Estado: ARCHIVADO. No se construyen nuevos builds.**
>
> Esta app se mantiene en el repo solo como referencia histórica del enfoque
> distribuido (worker en laptops Windows con IP residencial peruana).
>
> **Reemplazado por**: `cashi-osiptel-worker` (Node.js + Playwright + 2Captcha)
> corriendo en la VM de QAS detrás de una VPN con salida peruana.
> Ver `cashi-osiptel-worker/docs/VPN-SETUP.md` para el setup actual.
>
> **Razón del pivot**: el modelo NO-ortogonal V17+ simplificó toda la cadena
> Osiptel a una columna chica en `metodos_contacto.estado_osiptel` actualizada
> sincrónicamente por un cliente HTTP en `web-service-cashi`. Ya no hay cola,
> dispatcher ni jobs a reclamar — desaparece el rol que justificaba el Electron.
> Hoja2 de `nuevoEnfoqueNoOrtogonico.xlsx` documenta el modelo destino.
>
> Si en el futuro la VPN PE resulta inviable y hay que volver al modelo
> distribuido, este código sigue siendo la base — pero requeriría reactivar
> los endpoints `/api/v1/osiptel/jobs/claim` y `/internal/callback` que la V17
> eliminó del backend Java.

---

## (Histórico) App Electron — descripción original

App Electron que corría en las laptops de supervisores de Cashi (Windows, IP residencial peruana). Procesaba jobs de validación Osiptel que el backend Java en AWS no podía hacer directo porque el WAF del portal bloquea rangos de cloud providers.

## Por qué Electron y no un container

El portal `checatuslineas.osiptel.gob.pe` bloquea con HTTP 500 cualquier petición que venga de un rango PTR de AWS/GCP/Azure. Una EC2 us-east-2 NO puede llegar al portal real. Una laptop en oficina con IP de Movistar / Claro / Bitel sí.

Beneficio extra: la misma app (Fase 2) servirá para validación WhatsApp via web.whatsapp.com — sin necesitar un worker pool separado de Node.js + whatsapp-web.js.

## Arquitectura

```
[ web-service-cashi (Java en AWS) ]
              ▲                ▲
              │ POST callback  │ POST claim
              │ (resultado)    │ (pide N jobs)
              │                │
[ Electron app en laptop PE ]
   ├── poller (cada 30s)
   ├── BrowserView oculto -> checatuslineas.osiptel.gob.pe
   ├── 2Captcha solver (reCAPTCHA v3)
   └── system tray (UI mínima)
```

El flujo es **pull-based**: la app inicia el contacto contra el backend; el backend nunca abre conexión a la app (lo cual es bueno porque las laptops están detrás de NAT).

## Privacidad (Ley 29733)

- El DNI plaintext viaja del backend al Electron solo cuando hay un job, y nunca se persiste localmente.
- Los logs enmascaran DNI (`*****995`).
- NO se persiste el nombre del titular bajo ninguna circunstancia.

## Quickstart dev

```bash
npm install
npm run dev
```

Al primer arranque la ventana abre el tab "Configuración". Llenar:
- **Backend URL**: ej. `https://api.contactototal.com.pe`
- **Worker token**: shared secret (lo mismo que `cashi.osiptel.worker-token` en application.properties del backend)
- **2Captcha API key**: cuenta en 2captcha.com

Guardar y "Probar conexión". El poller arranca automáticamente.

## Build de instalador

```bash
npm install
npm run pack          # genera release/cashi-desktop-scraper-0.1.0-setup.exe
```

Distribuir el `.exe` a las laptops de supervisores. Una vez instalado, vive en `system tray` (icono cerca del reloj).

## Operación

- Tray icon → click derecho → menú: Pausar, Configuración, Ver logs, Salir.
- La ventana de status se oculta al cerrar (la app sigue en tray).
- Los logs viven en `%APPDATA%\cashi-desktop-scraper\logs\`.
- La sesión de Chromium del scraping se conserva entre arranques (`persist:osiptel`) - cookies y caché del portal Osiptel sobreviven a reinicio.

## Endpoints del backend que consume

| Verbo | Ruta | Uso |
|---|---|---|
| POST | `/api/v1/osiptel/jobs/claim` | Pide N jobs PENDING; backend los marca IN_PROGRESS y devuelve `[{validationId, dni, dniType}]` |
| POST | `/api/v1/osiptel/internal/callback` | Reporta resultado de un job ya procesado |
| GET | `/api/v1/osiptel/jobs/ping` | Liveness (botón "Probar conexión") |

Auth: header `X-Worker-Token`.

## Variables vs flags

Todo está en `electron-store` (`%APPDATA%\cashi-desktop-scraper\config.json`). No hay `.env`. Configuración se cambia desde la UI; persistente entre arranques.
