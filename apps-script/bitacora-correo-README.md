# Apps Script — Correo a la bitácora (Iniciativas y proyectos)

Como el «email del item» de Monday: cada iniciativa y cada entregable y actividad de un proyecto (desde 2026-12-10)
tiene **su propia dirección**, y lo que se manda ahí aparece en su bitácora (asunto, texto y adjuntos), a nombre de quien
lo mandó.

- La dirección es **la cuenta del PMO con «+»**: `pmo+in-120.k7f3q2@c807.com`. Gmail entrega en la misma cuenta todo lo
  que va a `pmo+cualquiercosa@c807.com`, así que no hace falta pedir nada al admin de Workspace.
  - `in-120` = el Ini ID; en un proyecto va el ID del elemento (`pm-024-007`, la columna «ID» del tablero).
  - `k7f3q2` = una etiqueta firmada para que nadie pueda adivinar la dirección de otro elemento.
  - La app la muestra en la bitácora (Gestión de Iniciativas, o la burbujita 💬 de cada fila del proyecto) con un botón **Copiar**.
- **El script es el mismo para los dos**: manda a la app todo lo que llega a `pmo+…`, y la app decide a qué elemento va.
  Extenderlo a los proyectos no requirió tocar el script (solo publicar la app).
- **Solo remitentes @c807.com** (decisión del PMO, 2026-12-03). Lo que mande alguien de fuera se ignora: que alguien de
  la empresa se lo reenvíe a la dirección.
- Se guarda el **texto nuevo** del correo: en una respuesta se quita el historial citado («El … escribió:»). Un correo
  **reenviado** se guarda completo. Hasta 10 adjuntos de 50 MB; las imágenes de la firma no.
- Sirve **Para, CC o CCO**. Un mismo correo puede ir a varios elementos (iniciativas o de proyectos).

## Cómo funciona

```
Correo → pmo+in-120.k7f3q2@c807.com → Gmail de la cuenta del PMO
   └─ este script (cada minuto) → POST /api/bitacora-correo (con APP_SECRET)
        ├─ la app valida dirección y remitente, crea la entrada en la bitácora y da una URL firmada por adjunto
        └─ el script sube cada adjunto directo a Storage y le avisa a la app («confirmar»)
```

La app no duplica: reconoce el `Message-ID` (tabla `bitacora_correos`). Si la app no responde, el script reintenta al
minuto siguiente. Los correos procesados quedan con la etiqueta **«Bitácora app»** en Gmail.

## Instalación (una sola vez)

1. **Vercel** → Settings → Environment Variables (Production), y **Redeploy**:
   - `BITACORA_CORREO` = la cuenta del PMO que va a recibir (p. ej. `pmo@c807.com`). Sin ella la bitácora no muestra
     dirección.
   - `BITACORA_CORREO_SECRET` = una clave larga al azar (márcala **Sensitive**).
2. Entra a <https://script.google.com> **con esa misma cuenta del PMO** → **Nuevo proyecto** → pega
   [`bitacora-correo.gs`](./bitacora-correo.gs).
3. **⚙️ Configuración del proyecto → Propiedades del script**:
   - `APP_URL` = `https://pmo-control-tower.vercel.app`
   - `APP_SECRET` = el mismo valor de `BITACORA_CORREO_SECRET`
4. Elige la función **`instalar`** y dale **Ejecutar**. Google pide permisos (leer y etiquetar Gmail, conectarse a la
   app): acepta. Crea el disparador de **cada minuto**.
5. Prueba: copia la dirección de una iniciativa en la app, mándale un correo desde tu cuenta @c807.com y espera 1–2
   minutos. En el script, **Ejecuciones** muestra cada vuelta; la función **`probar`** lista (sin mandar nada) los
   correos de la última hora que irían a la app.

Para apagarlo: ejecuta **`desinstalar`**.

## Si algo no llega

- **Ejecuciones** del script: un error «La app respondió 404» = el cambio todavía no está publicado en Vercel;
  «401» = `APP_SECRET` no coincide con `BITACORA_CORREO_SECRET`; «503 … BITACORA_CORREO» = falta esa variable en Vercel
  (o el Redeploy). Estos errores de configuración no hacen que se pierda el correo: se reintenta cada minuto.
- Ya arreglado, para pasar lo que llegó mientras tanto: ejecuta **`revisarUltimoDia`** (vuelve a revisar las últimas
  24 horas; no duplica).
- «Ignorado: el remitente no es de la empresa» = lo mandó una cuenta de fuera.
- «Ignorado: la dirección no corresponde…» = la dirección está mal copiada, o la iniciativa o el elemento del proyecto se
  archivó. También si la dirección es de un proyecto y la versión publicada de la app todavía no los conocía: ya publicada,
  **`revisarUltimoDia`** los vuelve a pasar.
- Un correo que falla 10 veces seguidas se salta (queda en el registro) para no trabar a los demás.
