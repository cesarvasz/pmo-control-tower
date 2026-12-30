// src/types/supabase.ts
// GENERADO desde el esquema de Supabase (MCP generate_typescript_types). No editar a mano:
// si cambia el esquema (supabase/migrations/), se vuelve a generar.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      app_users: {
        Row: {
          created_at: string
          default_page: string | null
          display_name: string
          email: string
          firebase_uid: string | null
          id: string
          must_change_password: boolean
          role_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          default_page?: string | null
          display_name?: string
          email: string
          firebase_uid?: string | null
          id: string
          must_change_password?: boolean
          role_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_page?: string | null
          display_name?: string
          email?: string
          firebase_uid?: string | null
          id?: string
          must_change_password?: boolean
          role_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_users_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      atraso_detalles: {
        Row: {
          item_id: string
          motivo: string
          reparto: Json | null
          responsable_legacy: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          item_id: string
          motivo?: string
          reparto?: Json | null
          responsable_legacy?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          item_id?: string
          motivo?: string
          reparto?: Json | null
          responsable_legacy?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      buenas_noticias_suplentes: {
        Row: {
          nombre: string
          semana: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          nombre: string
          semana: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          nombre?: string
          semana?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      bitacora_correos: {
        Row: {
          asunto: string | null
          comentario_id: string | null
          creado_at: string
          elemento_id: string
          id: string
          mensaje_id: string
          remitente: string
        }
        Insert: {
          asunto?: string | null
          comentario_id?: string | null
          creado_at?: string
          elemento_id: string
          id?: string
          mensaje_id: string
          remitente: string
        }
        Update: {
          asunto?: string | null
          comentario_id?: string | null
          creado_at?: string
          elemento_id?: string
          id?: string
          mensaje_id?: string
          remitente?: string
        }
        Relationships: [
          {
            foreignKeyName: "bitacora_correos_comentario_id_fkey"
            columns: ["comentario_id"]
            isOneToOne: false
            referencedRelation: "elemento_comentarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bitacora_correos_elemento_id_fkey"
            columns: ["elemento_id"]
            isOneToOne: false
            referencedRelation: "elementos"
            referencedColumns: ["id"]
          },
        ]
      }
      board_alcance: {
        Row: {
          alcance: string
          board_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          alcance: string
          board_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          alcance?: string
          board_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      cku_survey_responses: {
        Row: {
          answers: Json
          id: string
          invalidated: boolean
          respondent_email: string
          respondent_name: string
          submitted_at: string
          survey_token: string
        }
        Insert: {
          answers?: Json
          id?: string
          invalidated?: boolean
          respondent_email: string
          respondent_name: string
          submitted_at?: string
          survey_token: string
        }
        Update: {
          answers?: Json
          id?: string
          invalidated?: boolean
          respondent_email?: string
          respondent_name?: string
          submitted_at?: string
          survey_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "cku_survey_responses_survey_token_fkey"
            columns: ["survey_token"]
            isOneToOne: false
            referencedRelation: "cku_surveys"
            referencedColumns: ["token"]
          },
        ]
      }
      cku_surveys: {
        Row: {
          cku: string
          cku_email: string
          created_at: string
          created_by_email: string
          entregable_id: string | null
          nombre: string
          token: string
        }
        Insert: {
          cku: string
          cku_email?: string
          created_at?: string
          created_by_email?: string
          entregable_id?: string | null
          nombre: string
          token: string
        }
        Update: {
          cku?: string
          cku_email?: string
          created_at?: string
          created_by_email?: string
          entregable_id?: string | null
          nombre?: string
          token?: string
        }
        Relationships: []
      }
      clasificacion: {
        Row: {
          clase: string
          id: string
          updated_at: string
          updated_by: string
        }
        Insert: {
          clase: string
          id: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          clase?: string
          id?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: []
      }
      cache_externo: {
        Row: {
          clave: string
          datos: Json
          guardado_at: string
        }
        Insert: {
          clave: string
          datos: Json
          guardado_at?: string
        }
        Update: {
          clave?: string
          datos?: Json
          guardado_at?: string
        }
        Relationships: []
      }
      categorias_costo: {
        Row: {
          clave: string
          es_rh: boolean
          etiqueta: string
          orden: number
        }
        Insert: {
          clave: string
          es_rh?: boolean
          etiqueta: string
          orden?: number
        }
        Update: {
          clave?: string
          es_rh?: boolean
          etiqueta?: string
          orden?: number
        }
        Relationships: []
      }
      costos_reales: {
        Row: {
          categoria: string
          creado_at: string
          documento: string | null
          elemento_id: string | null
          estado: string
          fecha: string
          id: string
          monto: number
          nota: string | null
          proveedor: string | null
          registrado_por: string | null
          tablero_id: string
          validado_at: string | null
          validado_por: string | null
        }
        Insert: {
          categoria: string
          creado_at?: string
          documento?: string | null
          elemento_id?: string | null
          estado?: string
          fecha: string
          id?: string
          monto: number
          nota?: string | null
          proveedor?: string | null
          registrado_por?: string | null
          tablero_id: string
          validado_at?: string | null
          validado_por?: string | null
        }
        Update: {
          categoria?: string
          creado_at?: string
          documento?: string | null
          elemento_id?: string | null
          estado?: string
          fecha?: string
          id?: string
          monto?: number
          nota?: string | null
          proveedor?: string | null
          registrado_por?: string | null
          tablero_id?: string
          validado_at?: string | null
          validado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "costos_reales_categoria_fkey"
            columns: ["categoria"]
            isOneToOne: false
            referencedRelation: "categorias_costo"
            referencedColumns: ["clave"]
          },
          {
            foreignKeyName: "costos_reales_elemento_id_fkey"
            columns: ["elemento_id"]
            isOneToOne: false
            referencedRelation: "elementos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "costos_reales_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      costos_software: {
        Row: {
          actualizado_at: string | null
          actualizado_por: string | null
          archivado_at: string | null
          creado_at: string
          creado_por: string | null
          descripcion: string
          id: string
          monto: number
          orden: number
          tablero_id: string
        }
        Insert: {
          actualizado_at?: string | null
          actualizado_por?: string | null
          archivado_at?: string | null
          creado_at?: string
          creado_por?: string | null
          descripcion: string
          id?: string
          monto: number
          orden?: number
          tablero_id: string
        }
        Update: {
          actualizado_at?: string | null
          actualizado_por?: string | null
          archivado_at?: string | null
          creado_at?: string
          creado_por?: string | null
          descripcion?: string
          id?: string
          monto?: number
          orden?: number
          tablero_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "costos_software_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      presupuesto_partidas: {
        Row: {
          categoria: string
          fase: string | null
          horas: number | null
          id: string
          monto: number
          presupuesto_id: string
        }
        Insert: {
          categoria: string
          fase?: string | null
          horas?: number | null
          id?: string
          monto: number
          presupuesto_id: string
        }
        Update: {
          categoria?: string
          fase?: string | null
          horas?: number | null
          id?: string
          monto?: number
          presupuesto_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "presupuesto_partidas_categoria_fkey"
            columns: ["categoria"]
            isOneToOne: false
            referencedRelation: "categorias_costo"
            referencedColumns: ["clave"]
          },
          {
            foreignKeyName: "presupuesto_partidas_presupuesto_id_fkey"
            columns: ["presupuesto_id"]
            isOneToOne: false
            referencedRelation: "presupuestos"
            referencedColumns: ["id"]
          },
        ]
      }
      presupuestos: {
        Row: {
          aprobado_at: string | null
          aprobado_por: string | null
          creado_at: string
          creado_por: string | null
          estado: string
          id: string
          monto_total: number
          nota: string | null
          tablero_id: string
          version: number
        }
        Insert: {
          aprobado_at?: string | null
          aprobado_por?: string | null
          creado_at?: string
          creado_por?: string | null
          estado: string
          id?: string
          monto_total?: number
          nota?: string | null
          tablero_id: string
          version: number
        }
        Update: {
          aprobado_at?: string | null
          aprobado_por?: string | null
          creado_at?: string
          creado_por?: string | null
          estado?: string
          id?: string
          monto_total?: number
          nota?: string | null
          tablero_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "presupuestos_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      directorio_campos: {
        Row: {
          archivado_at: string | null
          creado_at: string
          creado_por: string | null
          id: string
          opciones: Json
          orden: number
          tipo: string
          titulo: string
        }
        Insert: {
          archivado_at?: string | null
          creado_at?: string
          creado_por?: string | null
          id?: string
          opciones?: Json
          orden?: number
          tipo: string
          titulo: string
        }
        Update: {
          archivado_at?: string | null
          creado_at?: string
          creado_por?: string | null
          id?: string
          opciones?: Json
          orden?: number
          tipo?: string
          titulo?: string
        }
        Relationships: []
      }
      directorio_costos_rol: {
        Row: {
          actualizado_at: string
          actualizado_por: string | null
          costo_hora: number
          rol: string
        }
        Insert: {
          actualizado_at?: string
          actualizado_por?: string | null
          costo_hora: number
          rol: string
        }
        Update: {
          actualizado_at?: string
          actualizado_por?: string | null
          costo_hora?: number
          rol?: string
        }
        Relationships: []
      }
      elemento_archivos: {
        Row: {
          borrado_at: string | null
          columna_id: string | null
          comentario_id: string | null
          creado_at: string
          elemento_id: string
          estado: string
          id: string
          monday_asset_id: string | null
          nombre: string
          ruta: string
          subido_email: string | null
          subido_por: string | null
          tablero_id: string
          tamano: number | null
          tipo_mime: string | null
        }
        Insert: {
          borrado_at?: string | null
          columna_id?: string | null
          comentario_id?: string | null
          creado_at?: string
          elemento_id: string
          estado?: string
          id?: string
          monday_asset_id?: string | null
          nombre: string
          ruta: string
          subido_email?: string | null
          subido_por?: string | null
          tablero_id: string
          tamano?: number | null
          tipo_mime?: string | null
        }
        Update: {
          borrado_at?: string | null
          columna_id?: string | null
          comentario_id?: string | null
          creado_at?: string
          elemento_id?: string
          estado?: string
          id?: string
          monday_asset_id?: string | null
          nombre?: string
          ruta?: string
          subido_email?: string | null
          subido_por?: string | null
          tablero_id?: string
          tamano?: number | null
          tipo_mime?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "elemento_archivos_columna_id_fkey"
            columns: ["columna_id"]
            isOneToOne: false
            referencedRelation: "tablero_columnas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "elemento_archivos_elemento_id_fkey"
            columns: ["elemento_id"]
            isOneToOne: false
            referencedRelation: "elementos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "elemento_archivos_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      elemento_comentarios: {
        Row: {
          autor_email: string | null
          autor_id: string | null
          autor_nombre: string
          borrado_at: string | null
          creado_at: string
          editado_at: string | null
          elemento_id: string
          id: string
          monday_update_id: string | null
          respuesta_a: string | null
          tablero_id: string
          texto: string
        }
        Insert: {
          autor_email?: string | null
          autor_id?: string | null
          autor_nombre?: string
          borrado_at?: string | null
          creado_at?: string
          editado_at?: string | null
          elemento_id: string
          id?: string
          monday_update_id?: string | null
          respuesta_a?: string | null
          tablero_id: string
          texto: string
        }
        Update: {
          autor_email?: string | null
          autor_id?: string | null
          autor_nombre?: string
          borrado_at?: string | null
          creado_at?: string
          editado_at?: string | null
          elemento_id?: string
          id?: string
          monday_update_id?: string | null
          respuesta_a?: string | null
          tablero_id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "elemento_comentarios_elemento_id_fkey"
            columns: ["elemento_id"]
            isOneToOne: false
            referencedRelation: "elementos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "elemento_comentarios_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      elementos: {
        Row: {
          actualizado_at: string
          atraso_detalle: string | null
          atraso_rol: string | null
          archivado_at: string | null
          creado_at: string
          creado_por: string | null
          grupo_id: string | null
          id: string
          monday_item_id: string | null
          nombre: string
          orden: number
          parent_id: string | null
          responsable_rol: string | null
          responsables: string[]
          tablero_id: string
          valores: Json
        }
        Insert: {
          actualizado_at?: string
          atraso_detalle?: string | null
          atraso_rol?: string | null
          archivado_at?: string | null
          creado_at?: string
          creado_por?: string | null
          grupo_id?: string | null
          id?: string
          monday_item_id?: string | null
          nombre?: string
          orden?: number
          parent_id?: string | null
          responsable_rol?: string | null
          responsables?: string[]
          tablero_id: string
          valores?: Json
        }
        Update: {
          actualizado_at?: string
          atraso_detalle?: string | null
          atraso_rol?: string | null
          archivado_at?: string | null
          creado_at?: string
          creado_por?: string | null
          grupo_id?: string | null
          id?: string
          monday_item_id?: string | null
          nombre?: string
          orden?: number
          parent_id?: string | null
          responsable_rol?: string | null
          responsables?: string[]
          tablero_id?: string
          valores?: Json
        }
        Relationships: [
          {
            foreignKeyName: "elementos_grupo_id_fkey"
            columns: ["grupo_id"]
            isOneToOne: false
            referencedRelation: "tablero_grupos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "elementos_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "elementos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "elementos_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      google_chat_borrador_archivos: {
        Row: {
          borrador: string
          creado_at: string
          email: string
          estado: string
          id: string
          nombre: string
          ruta: string
          tamano: number | null
          tipo_mime: string | null
        }
        Insert: {
          borrador: string
          creado_at?: string
          email: string
          estado?: string
          id?: string
          nombre: string
          ruta: string
          tamano?: number | null
          tipo_mime?: string | null
        }
        Update: {
          borrador?: string
          creado_at?: string
          email?: string
          estado?: string
          id?: string
          nombre?: string
          ruta?: string
          tamano?: number | null
          tipo_mime?: string | null
        }
        Relationships: []
      }
      google_chat_contactos: {
        Row: {
          actualizado_at: string
          email: string
          espacio_dm: string | null
          usuario: string | null
        }
        Insert: {
          actualizado_at?: string
          email: string
          espacio_dm?: string | null
          usuario?: string | null
        }
        Update: {
          actualizado_at?: string
          email?: string
          espacio_dm?: string | null
          usuario?: string | null
        }
        Relationships: []
      }
      google_conexiones: {
        Row: {
          actualizado_at: string
          conectado_at: string
          estado: string
          google_email: string
          google_sub: string
          scopes: string[]
          secreto_id: string
          ultimo_error: string | null
          usuario_id: string
        }
        Insert: {
          actualizado_at?: string
          conectado_at?: string
          estado?: string
          google_email: string
          google_sub: string
          scopes?: string[]
          secreto_id: string
          ultimo_error?: string | null
          usuario_id: string
        }
        Update: {
          actualizado_at?: string
          conectado_at?: string
          estado?: string
          google_email?: string
          google_sub?: string
          scopes?: string[]
          secreto_id?: string
          ultimo_error?: string | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "google_conexiones_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: true
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
        ]
      }
      google_drive_conexiones: {
        Row: {
          actualizado_at: string
          conectado_at: string
          email: string
          estado: string
          google_sub: string
          scopes: string[]
          secreto_id: string
          ultimo_error: string | null
        }
        Insert: {
          actualizado_at?: string
          conectado_at?: string
          email: string
          estado?: string
          google_sub: string
          scopes?: string[]
          secreto_id: string
          ultimo_error?: string | null
        }
        Update: {
          actualizado_at?: string
          conectado_at?: string
          email?: string
          estado?: string
          google_sub?: string
          scopes?: string[]
          secreto_id?: string
          ultimo_error?: string | null
        }
        Relationships: []
      }
      implementacion_metas_cliente: {
        Row: {
          cliente: string
          cm1: number
          desde: string | null
          updated_at: string
          updated_by: string | null
          vol: number
        }
        Insert: {
          cliente: string
          cm1: number
          desde?: string | null
          updated_at?: string
          updated_by?: string | null
          vol: number
        }
        Update: {
          cliente?: string
          cm1?: number
          desde?: string | null
          updated_at?: string
          updated_by?: string | null
          vol?: number
        }
        Relationships: []
      }
      implementacion_objetivos: {
        Row: {
          mes: string
          objetivo: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          mes: string
          objetivo: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          mes?: string
          objetivo?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      menu_groups: {
        Row: {
          created_at: string
          icon: string
          id: string
          is_system: boolean
          name: string
          page_keys: string[]
          updated_at: string
        }
        Insert: {
          created_at?: string
          icon?: string
          id?: string
          is_system?: boolean
          name: string
          page_keys?: string[]
          updated_at?: string
        }
        Update: {
          created_at?: string
          icon?: string
          id?: string
          is_system?: boolean
          name?: string
          page_keys?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      metodologia_califs: {
        Row: {
          comentario: string
          key: string
          score: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          comentario?: string
          key: string
          score: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          comentario?: string
          key?: string
          score?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      minuta_acciones: {
        Row: {
          accion: string
          estado: string
          fecha_compromiso: string | null
          hecha_at: string | null
          hecha_por: string | null
          id: string
          minuta_id: string
          orden: number
          responsable_persona_id: string | null
          responsable_texto: string | null
          tablero_id: string
        }
        Insert: {
          accion: string
          estado?: string
          fecha_compromiso?: string | null
          hecha_at?: string | null
          hecha_por?: string | null
          id?: string
          minuta_id: string
          orden?: number
          responsable_persona_id?: string | null
          responsable_texto?: string | null
          tablero_id: string
        }
        Update: {
          accion?: string
          estado?: string
          fecha_compromiso?: string | null
          hecha_at?: string | null
          hecha_por?: string | null
          id?: string
          minuta_id?: string
          orden?: number
          responsable_persona_id?: string | null
          responsable_texto?: string | null
          tablero_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "minuta_acciones_minuta_id_fkey"
            columns: ["minuta_id"]
            isOneToOne: false
            referencedRelation: "minutas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "minuta_acciones_responsable_persona_id_fkey"
            columns: ["responsable_persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "minuta_acciones_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      minuta_partes: {
        Row: {
          creado_at: string
          duracion_seg: number
          error: string | null
          estado: string
          id: string
          inicio_seg: number
          intentos: number
          minuta_id: string
          modelo: string | null
          numero: number
          procesando_desde: string | null
          ruta: string | null
          tablero_id: string
          tamano: number | null
          tipo: string
          transcripcion: string | null
        }
        Insert: {
          creado_at?: string
          duracion_seg?: number
          error?: string | null
          estado?: string
          id?: string
          inicio_seg?: number
          intentos?: number
          minuta_id: string
          modelo?: string | null
          numero: number
          procesando_desde?: string | null
          ruta?: string | null
          tablero_id: string
          tamano?: number | null
          tipo: string
          transcripcion?: string | null
        }
        Update: {
          creado_at?: string
          duracion_seg?: number
          error?: string | null
          estado?: string
          id?: string
          inicio_seg?: number
          intentos?: number
          minuta_id?: string
          modelo?: string | null
          numero?: number
          procesando_desde?: string | null
          ruta?: string | null
          tablero_id?: string
          tamano?: number | null
          tipo?: string
          transcripcion?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "minuta_partes_minuta_id_fkey"
            columns: ["minuta_id"]
            isOneToOne: false
            referencedRelation: "minutas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "minuta_partes_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      minutas: {
        Row: {
          archivo_nombre: string | null
          archivo_ruta: string | null
          archivo_tamano: number | null
          archivo_tipo: string | null
          contenido: Json | null
          creado_at: string
          creado_email: string | null
          creado_nombre: string
          creado_por: string | null
          editado_at: string | null
          editado_nombre: string | null
          error: string | null
          estado: string
          fecha_reunion: string
          id: string
          modelo: string | null
          origen: string
          partes_total: number | null
          participantes: Json
          procesando_desde: string | null
          publicado_at: string | null
          publicado_nombre: string | null
          tablero_id: string
          titulo: string
          transcripcion: string | null
        }
        Insert: {
          archivo_nombre?: string | null
          archivo_ruta?: string | null
          archivo_tamano?: number | null
          archivo_tipo?: string | null
          contenido?: Json | null
          creado_at?: string
          creado_email?: string | null
          creado_nombre?: string
          creado_por?: string | null
          editado_at?: string | null
          editado_nombre?: string | null
          error?: string | null
          estado?: string
          fecha_reunion: string
          id?: string
          modelo?: string | null
          origen: string
          partes_total?: number | null
          participantes?: Json
          procesando_desde?: string | null
          publicado_at?: string | null
          publicado_nombre?: string | null
          tablero_id: string
          titulo: string
          transcripcion?: string | null
        }
        Update: {
          archivo_nombre?: string | null
          archivo_ruta?: string | null
          archivo_tamano?: number | null
          archivo_tipo?: string | null
          contenido?: Json | null
          creado_at?: string
          creado_email?: string | null
          creado_nombre?: string
          creado_por?: string | null
          editado_at?: string | null
          editado_nombre?: string | null
          error?: string | null
          estado?: string
          fecha_reunion?: string
          id?: string
          modelo?: string | null
          origen?: string
          partes_total?: number | null
          participantes?: Json
          procesando_desde?: string | null
          publicado_at?: string | null
          publicado_nombre?: string | null
          tablero_id?: string
          titulo?: string
          transcripcion?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "minutas_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      on_hold: {
        Row: {
          created_at: string
          created_by: string
          id: string
          motivo: string
          tipo: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id: string
          motivo?: string
          tipo: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          motivo?: string
          tipo?: string
        }
        Relationships: []
      }
      personas: {
        Row: {
          activo: boolean
          actualizado_at: string
          app_user_id: string | null
          creado_at: string
          email: string | null
          extra: Json
          grupo: string | null
          hrs_mes: number | null
          id: string
          monday_item_id: string | null
          nombre: string
          rol: string | null
          tld: string | null
        }
        Insert: {
          activo?: boolean
          actualizado_at?: string
          app_user_id?: string | null
          creado_at?: string
          email?: string | null
          extra?: Json
          grupo?: string | null
          hrs_mes?: number | null
          id?: string
          monday_item_id?: string | null
          nombre: string
          rol?: string | null
          tld?: string | null
        }
        Update: {
          activo?: boolean
          actualizado_at?: string
          app_user_id?: string | null
          creado_at?: string
          email?: string | null
          extra?: Json
          grupo?: string | null
          hrs_mes?: number | null
          id?: string
          monday_item_id?: string | null
          nombre?: string
          rol?: string | null
          tld?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personas_app_user_id_fkey"
            columns: ["app_user_id"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
        ]
      }
      pm_backups: {
        Row: {
          backup_persona_id: string
          creado_at: string
          creado_por: string | null
          elemento_id: string | null
          id: string
          tablero_id: string | null
        }
        Insert: {
          backup_persona_id: string
          creado_at?: string
          creado_por?: string | null
          elemento_id?: string | null
          id?: string
          tablero_id?: string | null
        }
        Update: {
          backup_persona_id?: string
          creado_at?: string
          creado_por?: string | null
          elemento_id?: string | null
          id?: string
          tablero_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pm_backups_backup_persona_id_fkey"
            columns: ["backup_persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pm_backups_elemento_id_fkey"
            columns: ["elemento_id"]
            isOneToOne: false
            referencedRelation: "elementos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pm_backups_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      plantillas: {
        Row: {
          actualizado_at: string
          archivada_at: string | null
          categoria: string
          clase: string | null
          creado_at: string
          creado_por: string | null
          definicion: Json
          descripcion: string | null
          id: string
          nombre: string
          tablero_origen_id: string | null
          version: number
        }
        Insert: {
          actualizado_at?: string
          archivada_at?: string | null
          categoria?: string
          clase?: string | null
          creado_at?: string
          creado_por?: string | null
          definicion?: Json
          descripcion?: string | null
          id?: string
          nombre: string
          tablero_origen_id?: string | null
          version?: number
        }
        Update: {
          actualizado_at?: string
          archivada_at?: string | null
          categoria?: string
          clase?: string | null
          creado_at?: string
          creado_por?: string | null
          definicion?: Json
          descripcion?: string | null
          id?: string
          nombre?: string
          tablero_origen_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "plantillas_tablero_origen_fk"
            columns: ["tablero_origen_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      preprod_restore_dates: {
        Row: {
          fecha: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          fecha: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          fecha?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      proj_item_baselines: {
        Row: {
          board_id: string
          cost: number
          item_id: string
          saved_at: string
        }
        Insert: {
          board_id: string
          cost?: number
          item_id: string
          saved_at?: string
        }
        Update: {
          board_id?: string
          cost?: number
          item_id?: string
          saved_at?: string
        }
        Relationships: []
      }
      push_suscripciones: {
        Row: {
          auth: string
          creado_at: string
          email: string
          endpoint: string
          p256dh: string
          ultimo_envio_at: string | null
          user_agent: string | null
        }
        Insert: {
          auth: string
          creado_at?: string
          email: string
          endpoint: string
          p256dh: string
          ultimo_envio_at?: string | null
          user_agent?: string | null
        }
        Update: {
          auth?: string
          creado_at?: string
          email?: string
          endpoint?: string
          p256dh?: string
          ultimo_envio_at?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      req_baselines: {
        Row: {
          cost_rh: number
          cost_sft: number
          req_id: string
          saved_at: string
        }
        Insert: {
          cost_rh?: number
          cost_sft?: number
          req_id: string
          saved_at?: string
        }
        Update: {
          cost_rh?: number
          cost_sft?: number
          req_id?: string
          saved_at?: string
        }
        Relationships: []
      }
      responsible_attributions: {
        Row: {
          item_id: string
          kind: string
          responsible: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          item_id: string
          kind: string
          responsible: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          item_id?: string
          kind?: string
          responsible?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reunion_diaria: {
        Row: {
          buenas_noticias: string
          cerrada_at: string | null
          cerrada_por: string | null
          fecha: string
          informa: string | null
          snapshot: Json | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          buenas_noticias?: string
          cerrada_at?: string | null
          cerrada_por?: string | null
          fecha: string
          informa?: string | null
          snapshot?: Json | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          buenas_noticias?: string
          cerrada_at?: string | null
          cerrada_por?: string | null
          fecha?: string
          informa?: string | null
          snapshot?: Json | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reunion_items: {
        Row: {
          cerrado_at: string | null
          cerrado_por: string | null
          creado_at: string
          creado_por: string | null
          datos: Json
          id: string
          orden: number
          tipo: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cerrado_at?: string | null
          cerrado_por?: string | null
          creado_at?: string
          creado_por?: string | null
          datos?: Json
          id?: string
          orden?: number
          tipo: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cerrado_at?: string | null
          cerrado_por?: string | null
          creado_at?: string
          creado_por?: string | null
          datos?: Json
          id?: string
          orden?: number
          tipo?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reunion_planes_atasco: {
        Row: {
          board_id: string
          plan: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          board_id: string
          plan?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          board_id?: string
          plan?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reuniones: {
        Row: {
          actualizado_at: string
          cancelada_at: string | null
          codigo: string
          creado_at: string
          creado_por: string | null
          descripcion: string | null
          elemento_id: string | null
          enlace_google: string | null
          estado: string
          fin: string
          google_calendar_id: string | null
          google_etag: string | null
          google_event_id: string | null
          id: string
          inicio: string
          invitados: Json
          meet_url: string | null
          organizador_email: string | null
          organizador_id: string | null
          origen: string
          tipo: string
          titulo: string
          zona: string
        }
        Insert: {
          actualizado_at?: string
          cancelada_at?: string | null
          codigo: string
          creado_at?: string
          creado_por?: string | null
          descripcion?: string | null
          elemento_id?: string | null
          enlace_google?: string | null
          estado?: string
          fin: string
          google_calendar_id?: string | null
          google_etag?: string | null
          google_event_id?: string | null
          id?: string
          inicio: string
          invitados?: Json
          meet_url?: string | null
          organizador_email?: string | null
          organizador_id?: string | null
          origen?: string
          tipo: string
          titulo: string
          zona?: string
        }
        Update: {
          actualizado_at?: string
          cancelada_at?: string | null
          codigo?: string
          creado_at?: string
          creado_por?: string | null
          descripcion?: string | null
          elemento_id?: string | null
          enlace_google?: string | null
          estado?: string
          fin?: string
          google_calendar_id?: string | null
          google_etag?: string | null
          google_event_id?: string | null
          id?: string
          inicio?: string
          invitados?: Json
          meet_url?: string | null
          organizador_email?: string | null
          organizador_id?: string | null
          origen?: string
          tipo?: string
          titulo?: string
          zona?: string
        }
        Relationships: [
          {
            foreignKeyName: "reuniones_elemento_id_fkey"
            columns: ["elemento_id"]
            isOneToOne: false
            referencedRelation: "elementos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reuniones_organizador_id_fkey"
            columns: ["organizador_id"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
        ]
      }
      prioridad_acuerdos: {
        Row: {
          acuerdo: string
          cerrado_at: string | null
          cerrado_nombre: string | null
          creado_at: string
          creado_nombre: string
          creado_por: string | null
          elemento_id: string | null
          estado: string
          estrategia_id: string
          fecha: string
          id: string
          responsable_nombre: string
          responsable_persona_id: string | null
        }
        Insert: {
          acuerdo: string
          cerrado_at?: string | null
          cerrado_nombre?: string | null
          creado_at?: string
          creado_nombre?: string
          creado_por?: string | null
          elemento_id?: string | null
          estado?: string
          estrategia_id: string
          fecha: string
          id?: string
          responsable_nombre: string
          responsable_persona_id?: string | null
        }
        Update: {
          acuerdo?: string
          cerrado_at?: string | null
          cerrado_nombre?: string | null
          creado_at?: string
          creado_nombre?: string
          creado_por?: string | null
          elemento_id?: string | null
          estado?: string
          estrategia_id?: string
          fecha?: string
          id?: string
          responsable_nombre?: string
          responsable_persona_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prioridad_acuerdos_estrategia_id_fkey"
            columns: ["estrategia_id"]
            isOneToOne: false
            referencedRelation: "elementos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prioridad_acuerdos_responsable_persona_id_fkey"
            columns: ["responsable_persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      riesgos: {
        Row: {
          creado_at: string
          creado_nombre: string
          creado_por: string | null
          criticidad: number | null
          descripcion: string
          editado_at: string | null
          editado_nombre: string | null
          estado: string
          estrategia: string | null
          fecha_plan: string | null
          fecha_real: string | null
          id: string
          impacto: number
          nombre: string
          numero: number
          plan: string
          probabilidad: number
          responsable_persona_id: string | null
          tablero_id: string
        }
        Insert: {
          creado_at?: string
          creado_nombre?: string
          creado_por?: string | null
          criticidad?: never
          descripcion?: string
          editado_at?: string | null
          editado_nombre?: string | null
          estado?: string
          estrategia?: string | null
          fecha_plan?: string | null
          fecha_real?: string | null
          id?: string
          impacto: number
          nombre: string
          numero: number
          plan?: string
          probabilidad: number
          responsable_persona_id?: string | null
          tablero_id: string
        }
        Update: {
          creado_at?: string
          creado_nombre?: string
          creado_por?: string | null
          criticidad?: never
          descripcion?: string
          editado_at?: string | null
          editado_nombre?: string | null
          estado?: string
          estrategia?: string | null
          fecha_plan?: string | null
          fecha_real?: string | null
          id?: string
          impacto?: number
          nombre?: string
          numero?: number
          plan?: string
          probabilidad?: number
          responsable_persona_id?: string | null
          tablero_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "riesgos_responsable_persona_id_fkey"
            columns: ["responsable_persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "riesgos_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string
          id: string
          is_system: boolean
          name: string
          permissions: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_system?: boolean
          name: string
          permissions?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_system?: boolean
          name?: string
          permissions?: Json
          updated_at?: string
        }
        Relationships: []
      }
      survey_responses: {
        Row: {
          answers: Json
          respondent_email: string
          submitted_at: string
          token: string
        }
        Insert: {
          answers?: Json
          respondent_email?: string
          submitted_at?: string
          token: string
        }
        Update: {
          answers?: Json
          respondent_email?: string
          submitted_at?: string
          token?: string
        }
        Relationships: []
      }
      surveys: {
        Row: {
          answered: boolean
          answered_at: string | null
          assigned_email: string
          assigned_name: string
          cku: string
          created_at: string
          created_by_email: string
          invalidated: boolean
          pm: string
          req_code: string
          req_id: string
          req_name: string
          token: string
        }
        Insert: {
          answered?: boolean
          answered_at?: string | null
          assigned_email: string
          assigned_name?: string
          cku?: string
          created_at?: string
          created_by_email?: string
          invalidated?: boolean
          pm?: string
          req_code?: string
          req_id: string
          req_name?: string
          token: string
        }
        Update: {
          answered?: boolean
          answered_at?: string | null
          assigned_email?: string
          assigned_name?: string
          cku?: string
          created_at?: string
          created_by_email?: string
          invalidated?: boolean
          pm?: string
          req_code?: string
          req_id?: string
          req_name?: string
          token?: string
        }
        Relationships: []
      }
      tablero_columnas: {
        Row: {
          ancho: number | null
          archivada_at: string | null
          config: Json
          id: string
          monday_column_id: string | null
          nivel: string
          oculta: boolean
          orden: number
          rol: string | null
          tablero_id: string
          tipo: string
          titulo: string
        }
        Insert: {
          ancho?: number | null
          archivada_at?: string | null
          config?: Json
          id?: string
          monday_column_id?: string | null
          nivel?: string
          oculta?: boolean
          orden?: number
          rol?: string | null
          tablero_id: string
          tipo: string
          titulo: string
        }
        Update: {
          ancho?: number | null
          archivada_at?: string | null
          config?: Json
          id?: string
          monday_column_id?: string | null
          nivel?: string
          oculta?: boolean
          orden?: number
          rol?: string | null
          tablero_id?: string
          tipo?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "tablero_columnas_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      tablero_grupos: {
        Row: {
          archivado_at: string | null
          color: string | null
          fase: string | null
          id: string
          monday_group_id: string | null
          orden: number
          tablero_id: string
          titulo: string
        }
        Insert: {
          archivado_at?: string | null
          color?: string | null
          fase?: string | null
          id?: string
          monday_group_id?: string | null
          orden?: number
          tablero_id: string
          titulo: string
        }
        Update: {
          archivado_at?: string | null
          color?: string | null
          fase?: string | null
          id?: string
          monday_group_id?: string | null
          orden?: number
          tablero_id?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "tablero_grupos_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      tablero_historial: {
        Row: {
          antes: Json | null
          campo: string
          columna_id: string | null
          creado_at: string
          despues: Json | null
          elemento_id: string | null
          id: number
          tablero_id: string
          usuario_email: string | null
          usuario_id: string | null
        }
        Insert: {
          antes?: Json | null
          campo: string
          columna_id?: string | null
          creado_at?: string
          despues?: Json | null
          elemento_id?: string | null
          id?: never
          tablero_id: string
          usuario_email?: string | null
          usuario_id?: string | null
        }
        Update: {
          antes?: Json | null
          campo?: string
          columna_id?: string | null
          creado_at?: string
          despues?: Json | null
          elemento_id?: string | null
          id?: never
          tablero_id?: string
          usuario_email?: string | null
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tablero_historial_columna_id_fkey"
            columns: ["columna_id"]
            isOneToOne: false
            referencedRelation: "tablero_columnas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tablero_historial_elemento_id_fkey"
            columns: ["elemento_id"]
            isOneToOne: false
            referencedRelation: "elementos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tablero_historial_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      tablero_permisos: {
        Row: {
          actualizado_at: string
          actualizado_por: string | null
          categoria: string | null
          columnas_editables: string[]
          id: string
          nivel: string
          rol_id: string
          solo_lo_mio: boolean
          tablero_id: string | null
        }
        Insert: {
          actualizado_at?: string
          actualizado_por?: string | null
          categoria?: string | null
          columnas_editables?: string[]
          id?: string
          nivel: string
          rol_id: string
          solo_lo_mio?: boolean
          tablero_id?: string | null
        }
        Update: {
          actualizado_at?: string
          actualizado_por?: string | null
          categoria?: string | null
          columnas_editables?: string[]
          id?: string
          nivel?: string
          rol_id?: string
          solo_lo_mio?: boolean
          tablero_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tablero_permisos_rol_id_fkey"
            columns: ["rol_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tablero_permisos_tablero_id_fkey"
            columns: ["tablero_id"]
            isOneToOne: false
            referencedRelation: "tableros"
            referencedColumns: ["id"]
          },
        ]
      }
      tablero_solicitudes_fecha: {
        Row: {
          aprobadores: Json
          columna_id: string
          comentario: string | null
          creado_at: string
          elemento_id: string
          estado: string
          fecha: string
          fecha_anterior: string | null
          id: string
          mensajes_chat: Json
          motivo_rechazo: string | null
          razon: string
          resuelto_at: string | null
          resuelto_por_email: string | null
          resuelto_por_nombre: string | null
          resuelto_via: string | null
          responsable_detalle: string | null
          responsable_id: string | null
          responsable_nombre: string
          responsable_rol: string | null
          sin_sponsor: boolean
          solicitado_por: string | null
          solicitado_por_email: string
          solicitado_por_nombre: string
          tablero_id: string
          ultimo_aviso_at: string | null
        }
        Insert: {
          aprobadores?: Json
          columna_id: string
          comentario?: string | null
          creado_at?: string
          elemento_id: string
          estado?: string
          fecha: string
          fecha_anterior?: string | null
          id?: string
          mensajes_chat?: Json
          motivo_rechazo?: string | null
          razon: string
          resuelto_at?: string | null
          resuelto_por_email?: string | null
          resuelto_por_nombre?: string | null
          resuelto_via?: string | null
          responsable_detalle?: string | null
          responsable_id?: string | null
          responsable_nombre: string
          responsable_rol?: string | null
          sin_sponsor?: boolean
          solicitado_por?: string | null
          solicitado_por_email: string
          solicitado_por_nombre: string
          tablero_id: string
          ultimo_aviso_at?: string | null
        }
        Update: {
          aprobadores?: Json
          columna_id?: string
          comentario?: string | null
          creado_at?: string
          elemento_id?: string
          estado?: string
          fecha?: string
          fecha_anterior?: string | null
          id?: string
          mensajes_chat?: Json
          motivo_rechazo?: string | null
          razon?: string
          resuelto_at?: string | null
          resuelto_por_email?: string | null
          resuelto_por_nombre?: string | null
          resuelto_via?: string | null
          responsable_detalle?: string | null
          responsable_id?: string | null
          responsable_nombre?: string
          responsable_rol?: string | null
          sin_sponsor?: boolean
          solicitado_por?: string | null
          solicitado_por_email?: string
          solicitado_por_nombre?: string
          tablero_id?: string
          ultimo_aviso_at?: string | null
        }
        Relationships: []
      }
      tableros: {
        Row: {
          actualizado_at: string
          archivado_at: string | null
          categoria: string
          codigo: string | null
          creado_at: string
          creado_por: string | null
          descripcion: string | null
          desde_iniciativa: string | null
          estrategia_id: string | null
          fecha_inicio: string | null
          id: string
          monday_board_id: string | null
          nombre: string
          oculto_at: string | null
          orden: number | null
          plantilla_id: string | null
        }
        Insert: {
          actualizado_at?: string
          archivado_at?: string | null
          categoria?: string
          codigo?: string | null
          creado_at?: string
          creado_por?: string | null
          descripcion?: string | null
          desde_iniciativa?: string | null
          estrategia_id?: string | null
          fecha_inicio?: string | null
          id?: string
          monday_board_id?: string | null
          nombre: string
          oculto_at?: string | null
          orden?: number | null
          plantilla_id?: string | null
        }
        Update: {
          actualizado_at?: string
          archivado_at?: string | null
          categoria?: string
          codigo?: string | null
          creado_at?: string
          creado_por?: string | null
          descripcion?: string | null
          desde_iniciativa?: string | null
          estrategia_id?: string | null
          fecha_inicio?: string | null
          id?: string
          monday_board_id?: string | null
          nombre?: string
          oculto_at?: string | null
          orden?: number | null
          plantilla_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tableros_estrategia_id_fkey"
            columns: ["estrategia_id"]
            isOneToOne: false
            referencedRelation: "elementos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tableros_plantilla_id_fkey"
            columns: ["plantilla_id"]
            isOneToOne: false
            referencedRelation: "plantillas"
            referencedColumns: ["id"]
          },
        ]
      }
      vpa_califs: {
        Row: {
          indicador: string
          mes: string
          nota: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          indicador: string
          mes: string
          nota: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          indicador?: string
          mes?: string
          nota?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      weekly_snapshots: {
        Row: {
          beneficio_confirmado: number
          calidad: number | null
          created_at: string
          cumplimiento: number | null
          evm: number | null
          nps: number | null
          week_of: string
        }
        Insert: {
          beneficio_confirmado?: number
          calidad?: number | null
          created_at?: string
          cumplimiento?: number | null
          evm?: number | null
          nps?: number | null
          week_of: string
        }
        Update: {
          beneficio_confirmado?: number
          calidad?: number | null
          created_at?: string
          cumplimiento?: number | null
          evm?: number | null
          nps?: number | null
          week_of?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      borrar_grupo: { Args: { p_id: string }; Returns: undefined }
      google_drive_guardar: {
        Args: {
          p_email: string
          p_google_sub: string
          p_refresh_token: string
          p_scopes: string[]
        }
        Returns: undefined
      }
      google_drive_leer_token: { Args: { p_email: string }; Returns: string }
      google_guardar_conexion: {
        Args: {
          p_google_email: string
          p_google_sub: string
          p_refresh_token: string
          p_scopes: string[]
          p_usuario: string
        }
        Returns: undefined
      }
      google_leer_token: { Args: { p_usuario: string }; Returns: string }
      guardar_fechas_preprod: {
        Args: { p_by: string; p_fechas: string[] }
        Returns: undefined
      }
      guardar_metas_implementacion: {
        Args: { p_by: string; p_metas: Json; p_objetivos: Json }
        Returns: undefined
      }
      minuta_reclamar_parte: {
        Args: { p_parte: string; p_vencido_min?: number }
        Returns: boolean
      }
      minuta_reemplazar_acciones: {
        Args: { p_acciones: Json; p_minuta: string }
        Returns: undefined
      }
      pmis_aprobar_presupuesto: {
        Args: { p_autor: string; p_id: string }
        Returns: undefined
      }
      pmis_guardar_presupuesto: {
        Args: { p_autor: string; p_nota: string; p_partidas: Json; p_tablero: string }
        Returns: string
      }
      reabrir_encuesta: { Args: { p_token: string }; Returns: undefined }
      responder_encuesta: {
        Args: { p_answers: Json; p_respondent_email: string; p_token: string }
        Returns: undefined
      }
      tablero_cambiar_valor: {
        Args: {
          p_columna: string
          p_elemento: string
          p_email: string
          p_usuario: string
          p_valor: Json
        }
        Returns: boolean
      }
      tablero_fijar_valores: { Args: { p_cambios: Json }; Returns: number }
      tablero_ids_persona: { Args: { p: Json }; Returns: string[] }
      tablero_recalcular_responsables: {
        Args: { p_tablero: string }
        Returns: number
      }
      tableros_usuario: {
        Args: { p_usuario: string }
        Returns: {
          persona_id: string
          pm_de: string[]
          pm_filas: string[]
          backup_tableros: string[]
          backup_elementos: string[]
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
