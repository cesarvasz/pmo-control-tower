// Prueba public/sw.js (el service worker de la app móvil) en un entorno simulado: los avisos push y el clic en ellos.
// Chrome sin ventana (el de las pruebas automáticas) no muestra avisos, así que la lógica del worker se prueba aquí.
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

type Oyente = (e: Record<string, unknown>) => void;

function cargarWorker(ventanas: { url: string; focus: () => Promise<void>; navigate: (u: string) => Promise<void> }[] = []) {
  const oyentes: Record<string, Oyente> = {};
  const showNotification = vi.fn(async () => {});
  const openWindow = vi.fn(async () => {});
  const self = {
    location: new URL("https://pmo-control-tower.vercel.app/sw.js"),
    addEventListener: (tipo: string, f: Oyente) => { oyentes[tipo] = f; },
    registration: { showNotification },
    clients: { matchAll: async () => ventanas, openWindow, claim: async () => {} },
    skipWaiting: () => {},
  };
  vm.runInNewContext(readFileSync(path.join(process.cwd(), "public/sw.js"), "utf8"), { self, caches: {}, fetch: () => {}, URL, console });
  /** Dispara un evento y espera lo que el worker pidió esperar (waitUntil). */
  const disparar = async (tipo: string, extra: Record<string, unknown>) => {
    let espera: Promise<unknown> = Promise.resolve();
    oyentes[tipo]({ ...extra, waitUntil: (p: Promise<unknown>) => { espera = p; } });
    await espera;
  };
  return { disparar, showNotification, openWindow };
}

const datos = (o: unknown) => ({ json: () => o, text: () => JSON.stringify(o) });

describe("service worker · avisos push", () => {
  it("muestra el aviso con su título, cuerpo, etiqueta y la pantalla que abre", async () => {
    const w = cargarWorker();
    await w.disparar("push", { data: datos({ titulo: "Nueva fecha por aprobar", cuerpo: "Ana pide…", url: "/aprobaciones", etiqueta: "nueva-fecha-1" }) });
    expect(w.showNotification).toHaveBeenCalledWith("Nueva fecha por aprobar", expect.objectContaining({
      body: "Ana pide…", tag: "nueva-fecha-1", renotify: true, data: { url: "/aprobaciones" }, icon: "/iconos/icono-192.png",
    }));
  });

  it("un aviso sin datos o con texto suelto igual se muestra", async () => {
    const w = cargarWorker();
    await w.disparar("push", { data: null });
    expect(w.showNotification).toHaveBeenCalledWith("PMO Control Tower", expect.objectContaining({ body: "", data: { url: "/" } }));
    await w.disparar("push", { data: { json: () => { throw new Error("no es JSON"); }, text: () => "hola" } });
    expect(w.showNotification).toHaveBeenLastCalledWith("PMO Control Tower", expect.objectContaining({ body: "hola" }));
  });

  it("al tocarlo, con la app abierta navega en esa ventana; sin ella, abre una", async () => {
    const ventana = { url: "https://pmo-control-tower.vercel.app/proyectos", focus: vi.fn(async () => {}), navigate: vi.fn(async () => {}) };
    const conApp = cargarWorker([ventana]);
    const notification = { data: { url: "/reunion-diaria" }, close: vi.fn() };
    await conApp.disparar("notificationclick", { notification });
    expect(notification.close).toHaveBeenCalled();
    expect(ventana.focus).toHaveBeenCalled();
    expect(ventana.navigate).toHaveBeenCalledWith("https://pmo-control-tower.vercel.app/reunion-diaria");
    expect(conApp.openWindow).not.toHaveBeenCalled();

    const sinApp = cargarWorker([]);
    await sinApp.disparar("notificationclick", { notification: { data: { url: "/aprobaciones" }, close: () => {} } });
    expect(sinApp.openWindow).toHaveBeenCalledWith("https://pmo-control-tower.vercel.app/aprobaciones");
  });
});
