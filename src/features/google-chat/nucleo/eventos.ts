// Bot de Google Chat · núcleo: leer un evento de Google Chat (formato Google Workspace add-on, el de las apps de Chat
// nuevas desde julio de 2025). Lógica PURA, sin nada de ningún flujo.

import type { AdjuntoChat } from "./flujo";

/** Lo que trae un evento de Google Chat (solo lo que usa el bot; el resto se ignora). */
export interface EventoChat {
  commonEventObject?: {
    parameters?: Record<string, string>;
    formInputs?: Record<string, { stringInputs?: { value?: string[] } } | undefined>;
  };
  authorizationEventObject?: { userIdToken?: string; systemIdToken?: string };
  chat?: {
    user?: { name?: string; displayName?: string; email?: string; type?: string };
    messagePayload?: { message?: MensajeChat; space?: EspacioChat };
    addedToSpacePayload?: { space?: EspacioChat };
    removedFromSpacePayload?: unknown;
    appCommandPayload?: {
      isDialogEvent?: boolean;
      dialogEventType?: string;
      appCommandMetadata?: { appCommandId?: number | string };
      message?: { slashCommand?: { commandId?: number | string } };
      space?: EspacioChat;
    };
    buttonClickedPayload?: { isDialogEvent?: boolean; dialogEventType?: string; message?: MensajeChat; space?: EspacioChat };
  };
}

/** Un espacio de Chat (lo que usa el bot): su nombre y si es el mensaje directo de una persona con el bot. */
export interface EspacioChat {
  name?: string;
  /** «DIRECT_MESSAGE», «SPACE», «GROUP_CHAT». */
  spaceType?: string;
  /** Forma vieja de spaceType: «DM», «ROOM». */
  type?: string;
  /** true = el mensaje directo entre UNA persona y el bot. */
  singleUserBotDm?: boolean;
}

/** El espacio del evento (venga de un mensaje, un botón, un comando o de que lo agregaron). */
export function espacioDeEvento(e: EventoChat): EspacioChat | null {
  const c = e.chat ?? {};
  return c.messagePayload?.space ?? c.buttonClickedPayload?.space ?? c.appCommandPayload?.space ?? c.addedToSpacePayload?.space ?? null;
}

/** ¿Es el mensaje directo de una persona con el bot? (ahí le escribe el bot cuando tiene algo que pedirle, p. ej. aprobar una fecha). */
export function esMensajeDirectoConBot(s: EspacioChat | null | undefined): boolean {
  if (!s?.name) return false;
  if (s.singleUserBotDm !== undefined) return s.singleUserBotDm;
  return s.spaceType === "DIRECT_MESSAGE" || s.type === "DM";
}

/** Un mensaje de Chat (lo que usa el bot). Los archivos vienen en `attachment` (recurso Attachment de la Chat API). */
export interface MensajeChat {
  name?: string;
  text?: string;
  sender?: { name?: string; email?: string };
  attachment?: {
    name?: string;
    contentName?: string;
    contentType?: string;
    source?: string;
    attachmentDataRef?: { resourceName?: string };
    driveDataRef?: { driveFileId?: string };
  }[];
}

/** Los archivos de un mensaje, ya leídos (los que no traen cómo descargarlos o enlazarlos se descartan). */
export function adjuntosDe(m: MensajeChat | undefined): AdjuntoChat[] {
  return (m?.attachment ?? []).flatMap((a): AdjuntoChat[] => {
    const recursoDatos = a.attachmentDataRef?.resourceName ?? null;
    const driveId = a.driveDataRef?.driveFileId ?? null;
    if (!recursoDatos && !driveId) return [];
    return [{
      nombreRecurso: a.name ?? "", nombre: a.contentName?.trim() || "archivo", tipoMime: a.contentType ?? null,
      origen: driveId && !recursoDatos ? "drive" : "subido", recursoDatos, driveId,
    }];
  });
}

/** Parámetros que llevan los botones del bot: a qué flujo vuelven y qué hacer. */
export const PARAM_FLUJO = "flujo";
export const PARAM_ACCION = "accion";
/** Acciones que entiende el núcleo (las demás las decide cada flujo). */
export const ACCION_ABRIR = "abrir";
export const ACCION_CANCELAR = "cancelar";

/** Qué pidió el usuario. */
export type Intencion =
  | { tipo: "comando"; comandoId: number } // un comando (/iniciativa, /status-card…): lo atiende el flujo con ese ID
  | { tipo: "boton"; flujo: string | null; accion: string } // un botón del bot (de un mensaje o de un diálogo)
  | { tipo: "saludo" } // le escribieron o lo agregaron a un espacio: se le muestra el menú
  | { tipo: "archivos"; adjuntos: AdjuntoChat[]; mensaje: string } // le mandaron archivos en un mensaje
  | { tipo: "ignorar" }; // lo quitaron de un espacio, u otro evento sin respuesta

export function intencionDe(e: EventoChat): Intencion {
  const chat = e.chat ?? {};
  const p = e.commonEventObject?.parameters ?? {};
  // Un botón, o un control que manda el formulario al cambiar (casilla con onChangeAction): ambos traen la acción del bot en
  // sus parámetros (si Chat no los marca como clic de botón, los parámetros bastan).
  if (chat.buttonClickedPayload || (p[PARAM_ACCION] && !chat.appCommandPayload && !chat.messagePayload)) {
    return { tipo: "boton", flujo: p[PARAM_FLUJO] || null, accion: p[PARAM_ACCION] || ACCION_ABRIR };
  }
  if (chat.appCommandPayload) {
    const id = chat.appCommandPayload.appCommandMetadata?.appCommandId ?? chat.appCommandPayload.message?.slashCommand?.commandId;
    const n = Number(id);
    return Number.isFinite(n) ? { tipo: "comando", comandoId: n } : { tipo: "saludo" };
  }
  const m = chat.messagePayload?.message;
  const adjuntos = adjuntosDe(m);
  if (adjuntos.length && m?.name) return { tipo: "archivos", adjuntos, mensaje: m.name };
  if (chat.messagePayload || chat.addedToSpacePayload) return { tipo: "saludo" };
  return { tipo: "ignorar" };
}

/** ¿Este evento sale de un diálogo (o pide abrir uno)? Si no, la respuesta tiene que ser un mensaje, no una tarjeta. */
export function esDeDialogo(e: EventoChat): boolean {
  const p = e.chat?.appCommandPayload ?? e.chat?.buttonClickedPayload;
  // Sin payload de comando ni de botón (p. ej. una casilla que mandó el formulario), lo delata el formulario que trae.
  return p ? !!p.isDialogEvent : !e.chat?.messagePayload && !!e.commonEventObject?.formInputs;
}

/** Lo que el usuario llenó en el diálogo, como texto por nombre de widget ("" = vacío). */
export function leerInputs(e: EventoChat, nombres: string[]): Record<string, string> {
  const inputs = e.commonEventObject?.formInputs ?? {};
  const out: Record<string, string> = {};
  for (const n of nombres) {
    const v = inputs[n]?.stringInputs?.value?.[0];
    out[n] = typeof v === "string" ? v.trim() : "";
  }
  return out;
}
