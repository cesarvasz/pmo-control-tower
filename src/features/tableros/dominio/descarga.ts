/**
 * URL firmada de Storage → la misma URL, pero para que el navegador baje el archivo con su nombre original.
 *
 * No se usa `createSignedUrl(ruta, s, { download: nombre })` porque supabase-js codifica el nombre DOS veces
 * (URLSearchParams y luego encodeURI sobre toda la URL): «Exclusión.pdf» bajaba como «Exclusi%C3%B3n.pdf». Aquí se
 * codifica una sola vez; Storage responde con `filename*=UTF-8''…`, que los navegadores usan tal cual (tildes, ñ, emoji).
 */
export function urlConNombreDeDescarga(urlFirmada: string, nombre: string): string {
  const limpio = nombre.trim();
  if (!limpio) return urlFirmada;
  return `${urlFirmada}${urlFirmada.includes("?") ? "&" : "?"}download=${encodeURIComponent(limpio)}`;
}
