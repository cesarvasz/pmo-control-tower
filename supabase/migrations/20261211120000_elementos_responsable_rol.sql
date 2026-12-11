-- Responsable por ROL (2026-12-11): un elemento de la plantilla puede tener como responsable a «quien tenga el rol PM / CKU» del proyecto en vez de una
-- persona fija. `responsable_rol` guarda ese rol ('pm' | 'cku'; null = responsable normal). Al crear el proyecto desde una iniciativa, la app pone en la
-- columna Responsable a la persona de ese rol; si después cambia el PM o el CKU, el botón «Reasignar roles» del proyecto actualiza solo los elementos marcados.
alter table public.elementos add column if not exists responsable_rol text;
alter table public.elementos drop constraint if exists elementos_responsable_rol_valido;
alter table public.elementos add constraint elementos_responsable_rol_valido check (responsable_rol is null or responsable_rol in ('pm', 'cku'));
