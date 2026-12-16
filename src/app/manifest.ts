import type { MetadataRoute } from "next";

// Manifest de la PWA: hace la app instalable y es la base del APK (Trusted Web Activity, ver docs/app-movil.md).
// El APK lee de aquí nombre, colores e íconos al generarse; si cambian, hay que volver a generar el APK.
// background_color = fondo de la pantalla de arranque (blanco, para que se vea el logo verde);
// theme_color = barra de estado del teléfono (el fondo del tema oscuro de la app).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "PMO Control Tower",
    short_name: "PMO CT",
    description: "Control Tower del PMO de C807: portafolio, proyectos, PML e iniciativas bajo la metodología VALOR.",
    lang: "es",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#ffffff",
    theme_color: "#0f1117",
    icons: [
      { src: "/iconos/icono-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/iconos/icono-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/iconos/icono-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
