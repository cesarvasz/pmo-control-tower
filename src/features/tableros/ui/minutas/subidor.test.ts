import { describe, expect, it } from "vitest";
import { ErrorPeticion, esPasajero, esperaDeIntento, SubidorDeGrabacion, type Conexion, type EstadoSubidor } from "./subidor";

const MINUTA = "11111111-2222-4333-8444-555555555555";
const DATOS = { titulo: "Comité", fechaReunion: "2026-12-28", participantes: [] };

type Respuesta = unknown | ErrorPeticion | ((datos: Record<string, unknown>) => unknown);

/** Un servidor de mentira: contesta lo que se le diga por operación (en orden) y anota todo lo que se le pide. */
function servidor(guion: Record<string, Respuesta[]> = {}, subidas: (ErrorPeticion | null)[] = []) {
  const pedidos: Record<string, unknown>[] = [];
  const archivos: { ruta: string; tamano: number }[] = [];
  const conexion: Conexion = {
    async enviar<T>(datos: Record<string, unknown>) {
      pedidos.push(datos);
      const op = String(datos.op);
      const siguiente = (guion[op] ?? []).shift();
      const r = typeof siguiente === "function" ? (siguiente as (d: Record<string, unknown>) => unknown)(datos) : siguiente;
      if (r instanceof ErrorPeticion) throw r;
      if (r !== undefined) return r as T;
      if (op === "parte.preparar") return { yaEsta: false, ruta: `t/minutas/${MINUTA}/parte-${datos.numero}.webm`, token: "tok" } as T;
      return { ok: true } as T;
    },
    async subir(ruta, _token, blob) {
      const e = subidas.shift();
      if (e) throw e;
      archivos.push({ ruta, tamano: blob.size });
    },
  };
  return { conexion, pedidos, archivos, ops: () => pedidos.map((p) => `${p.op}${p.numero ? ` ${p.numero}` : ""}`) };
}

const parte = (numero: number, segundos = 600) => ({
  numero, blob: new Blob([new Uint8Array(1000 + numero)], { type: "audio/webm" }), tipo: "audio/webm;codecs=opus",
  inicioSeg: (numero - 1) * 600, duracionSeg: segundos,
});

function subidor(s: ReturnType<typeof servidor>, esperas: number[] = []) {
  let ultimo: EstadoSubidor | null = null;
  const sub = new SubidorDeGrabacion(MINUTA, { fechaReunion: "2026-12-28" }, s.conexion, (e) => { ultimo = e; },
    async (ms) => { esperas.push(ms); });
  return { sub, estado: () => ultimo! };
}

describe("subidor de la grabación", () => {
  it("crea la minuta, sube las partes en orden y al final la termina con cuántas subió", async () => {
    const s = servidor();
    const { sub, estado } = subidor(s);
    sub.arrancar();
    sub.agregar(parte(1));
    sub.agregar(parte(2));
    await sub.quieto();
    expect(sub.pendiente).toBe(false);
    sub.agregar(parte(3, 125));
    sub.terminar(DATOS);
    await sub.quieto();
    expect(s.ops()).toEqual([
      "grabacion.iniciar",
      "parte.preparar 1", "parte.confirmar 1", "parte.preparar 2", "parte.confirmar 2", "parte.preparar 3", "parte.confirmar 3",
      "grabacion.terminar",
    ]);
    expect(s.pedidos[0]).toMatchObject({ minutaId: MINUTA, fechaReunion: "2026-12-28" });
    expect(s.pedidos.at(-1)).toMatchObject({ minutaId: MINUTA, titulo: "Comité", partes: 3 });
    expect(s.pedidos.find((p) => p.op === "parte.confirmar" && p.numero === 3)).toMatchObject({ inicioSeg: 1200, duracionSeg: 125, tamano: 1003 });
    expect(s.archivos.map((a) => a.tamano)).toEqual([1001, 1002, 1003]);
    expect(estado()).toMatchObject({ creada: true, terminada: true, terminando: false, detenido: null });
    expect(estado().partes.map((p) => p.estado)).toEqual(["subida", "subida", "subida"]);
    expect(sub.pendiente).toBe(false);
  });

  it("sin conexión espera y reintenta (2 s, 4 s…) sin perder la parte", async () => {
    const sinRed = () => new ErrorPeticion("Failed to fetch", 0);
    const s = servidor({ "grabacion.iniciar": [sinRed()], "parte.confirmar": [sinRed(), new ErrorPeticion("Ocupado", 503)] }, [sinRed()]);
    const esperas: number[] = [];
    const { sub, estado } = subidor(s, esperas);
    sub.arrancar();
    sub.agregar(parte(1));
    await sub.quieto();
    // iniciar falla una vez (y luego sale bien: la cuenta vuelve a 0); después, seguidos: la subida a Storage y confirmar dos veces.
    expect(esperas).toEqual([2000, 2000, 4000, 8000]);
    expect(s.archivos).toHaveLength(3); // se vuelve a subir en cada intento (la ruta es la misma: upsert)
    expect(estado().partes[0].estado).toBe("subida");
    expect(estado().reintentando).toBeNull();
  });

  it("si la parte ya había llegado (se perdió la respuesta), no la vuelve a subir", async () => {
    const s = servidor({ "parte.preparar": [{ yaEsta: true }] });
    const { sub, estado } = subidor(s);
    sub.arrancar();
    sub.agregar(parte(1));
    await sub.quieto();
    expect(s.ops()).toEqual(["grabacion.iniciar", "parte.preparar 1"]);
    expect(s.archivos).toHaveLength(0);
    expect(estado().partes[0].estado).toBe("subida");
  });

  it("una parte que el servidor no acepta se salta y lo demás sigue", async () => {
    const s = servidor({ "parte.preparar": [new ErrorPeticion("Formato de audio no aceptado", 400)] }, []);
    const { sub, estado } = subidor(s);
    sub.arrancar();
    sub.agregar(parte(1));
    sub.agregar(parte(2));
    sub.terminar(DATOS);
    await sub.quieto();
    expect(estado().partes.map((p) => p.estado)).toEqual(["fallo", "subida"]);
    expect(estado().partes[0].error).toBe("Formato de audio no aceptado");
    expect(s.pedidos.at(-1)).toMatchObject({ op: "grabacion.terminar", partes: 1 });
    expect(estado().terminada).toBe(true);
  });

  it("si la grabación se terminó o se borró en otro lado, se detiene y no sube más", async () => {
    const s = servidor({ "parte.confirmar": [new ErrorPeticion("Esta grabación ya terminó", 409)] });
    const { sub, estado } = subidor(s);
    sub.arrancar();
    sub.agregar(parte(1));
    await sub.quieto();
    sub.agregar(parte(2));
    await sub.quieto();
    expect(estado().detenido).toBe("Esta grabación ya terminó");
    expect(s.ops()).toEqual(["grabacion.iniciar", "parte.preparar 1", "parte.confirmar 1"]);
    expect(sub.pendiente).toBe(false);

    const s2 = servidor({ "parte.preparar": [new ErrorPeticion("La minuta ya no existe", 404)] });
    const b = subidor(s2);
    b.sub.arrancar();
    b.sub.agregar(parte(1));
    await b.sub.quieto();
    expect(b.estado().detenido).toMatch(/ya no existe/);
  });

  it("al terminar, un dato inválido se puede corregir y volver a pedir", async () => {
    const s = servidor({ "grabacion.terminar": [new ErrorPeticion("La fecha de la reunión no es válida", 400)] });
    const { sub, estado } = subidor(s);
    sub.arrancar();
    sub.agregar(parte(1));
    sub.terminar({ ...DATOS, fechaReunion: "2026-13-40" });
    await sub.quieto();
    expect(estado()).toMatchObject({ terminada: false, terminando: false, errorAlTerminar: "La fecha de la reunión no es válida" });
    sub.terminar(DATOS);
    await sub.quieto();
    expect(estado()).toMatchObject({ terminada: true, errorAlTerminar: null });
  });

  it("descartar deja de reintentar", async () => {
    let despertar: (() => void) | null = null;
    const s = servidor({ "grabacion.iniciar": [new ErrorPeticion("Failed to fetch", 0)] });
    const sub = new SubidorDeGrabacion(MINUTA, { fechaReunion: "2026-12-28" }, s.conexion, () => {},
      (_ms, alDespertar) => new Promise<void>((listo) => { despertar = listo; alDespertar(listo); }));
    sub.arrancar();
    sub.agregar(parte(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(despertar).not.toBeNull(); // está esperando para reintentar
    await sub.detener("Descartada");
    expect(s.ops()).toEqual(["grabacion.iniciar"]);
    expect(sub.estado().detenido).toBe("Descartada");
  });

  it("qué se reintenta y cuánto se espera", () => {
    expect([0, 401, 408, 429, 500, 503].every(esPasajero)).toBe(true);
    expect([400, 403, 404, 409].some(esPasajero)).toBe(false);
    expect([1, 2, 3, 4, 5, 6, 20].map(esperaDeIntento)).toEqual([2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });
});
