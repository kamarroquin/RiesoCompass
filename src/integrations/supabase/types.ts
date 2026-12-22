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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      access_actions: {
        Row: {
          action: string
          created_at: string
          created_by: string
          created_by_name: string | null
          id: string
          organization_id: string
          target_email: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          created_by: string
          created_by_name?: string | null
          id?: string
          organization_id: string
          target_email: string
        }
        Update: {
          action?: string
          created_at?: string
          created_by?: string
          created_by_name?: string | null
          id?: string
          organization_id?: string
          target_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "access_actions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      action_plan_steps: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          done_at: string | null
          done_by: string | null
          done_by_name: string | null
          done_note: string | null
          due_date: string
          id: string
          organization_id: string
          plan_id: string
          position: number
          responsible_name: string
          verified_at: string | null
          verified_by: string | null
          verified_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description: string
          done_at?: string | null
          done_by?: string | null
          done_by_name?: string | null
          done_note?: string | null
          due_date: string
          id?: string
          organization_id: string
          plan_id: string
          position?: number
          responsible_name: string
          verified_at?: string | null
          verified_by?: string | null
          verified_by_name?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string
          done_at?: string | null
          done_by?: string | null
          done_by_name?: string | null
          done_note?: string | null
          due_date?: string
          id?: string
          organization_id?: string
          plan_id?: string
          position?: number
          responsible_name?: string
          verified_at?: string | null
          verified_by?: string | null
          verified_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "action_plan_steps_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "action_plan_steps_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "action_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      action_plan_updates: {
        Row: {
          changed_by: string
          changed_by_name: string | null
          created_at: string
          due_date: string
          id: string
          note: string | null
          plan_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          changed_by: string
          changed_by_name?: string | null
          created_at?: string
          due_date: string
          id?: string
          note?: string | null
          plan_id: string
          status: string
        }
        Update: {
          changed_by?: string
          changed_by_name?: string | null
          created_at?: string
          due_date?: string
          id?: string
          note?: string | null
          plan_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "action_plan_updates_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "action_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      action_plans: {
        Row: {
          completed_at: string | null
          control_id: string | null
          control_text: string | null
          created_at: string
          created_by: string
          description: string
          due_date: string
          id: string
          organization_id: string
          responsible_id: string
          responsible_name: string | null
          risk_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          control_id?: string | null
          control_text?: string | null
          created_at?: string
          created_by: string
          description: string
          due_date: string
          id?: string
          organization_id?: string
          responsible_id: string
          responsible_name?: string | null
          risk_id: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          control_id?: string | null
          control_text?: string | null
          created_at?: string
          created_by?: string
          description?: string
          due_date?: string
          id?: string
          organization_id?: string
          responsible_id?: string
          responsible_name?: string | null
          risk_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "action_plans_control_id_fkey"
            columns: ["control_id"]
            isOneToOne: false
            referencedRelation: "controls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "action_plans_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "action_plans_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          home_organization_id: string | null
          id: boolean
        }
        ComputedFields: never
        Insert: {
          home_organization_id?: string | null
          id?: boolean
        }
        Update: {
          home_organization_id?: string | null
          id?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_home_organization_id_fkey"
            columns: ["home_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      areas: {
        Row: {
          active: boolean
          created_at: string
          id: string
          management_unit_id: string | null
          name: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          management_unit_id?: string | null
          name: string
          organization_id?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          management_unit_id?: string | null
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "areas_management_unit_id_fkey"
            columns: ["management_unit_id"]
            isOneToOne: false
            referencedRelation: "management_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "areas_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      business_lines: {
        Row: {
          active: boolean
          description: string | null
          id: string
          name: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          description?: string | null
          id?: string
          name: string
          organization_id?: string
        }
        Update: {
          active?: boolean
          description?: string | null
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_lines_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          active: boolean
          created_at: string
          id: string
          is_default: boolean
          name: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          organization_id?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "companies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      control_movements: {
        Row: {
          actor: string | null
          actor_name: string | null
          area_id: string | null
          control_id: string
          created_at: string
          id: string
          kind: string
          note: string
          occurred_on: string
          organization_id: string
          result: string | null
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          actor_name?: string | null
          area_id?: string | null
          control_id: string
          created_at?: string
          id?: string
          kind: string
          note?: string
          occurred_on?: string
          organization_id: string
          result?: string | null
        }
        Update: {
          actor?: string | null
          actor_name?: string | null
          area_id?: string | null
          control_id?: string
          created_at?: string
          id?: string
          kind?: string
          note?: string
          occurred_on?: string
          organization_id?: string
          result?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "control_movements_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "control_movements_control_id_fkey"
            columns: ["control_id"]
            isOneToOne: false
            referencedRelation: "controls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "control_movements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      controls: {
        Row: {
          active: boolean
          annual_cost: number | null
          code: string | null
          created_at: string
          created_by: string | null
          d_ejecucion: number
          d_evidencia: number
          d_finalidad: number
          d_frecuencia: number
          d_mejora: number
          d_responsable: number
          description: string
          design: number
          e_diseno: boolean
          e_eventos: boolean
          e_evidencia: boolean
          effectiveness: number
          id: string
          management_unit_id: string | null
          mit_impact: number
          mit_probability: number
          name: string
          organization_id: string | null
          risk_id: string | null
          supervisor: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          annual_cost?: number | null
          code?: string | null
          created_at?: string
          created_by?: string | null
          d_ejecucion?: number
          d_evidencia?: number
          d_finalidad?: number
          d_frecuencia?: number
          d_mejora?: number
          d_responsable?: number
          description?: string
          design?: number
          e_diseno?: boolean
          e_eventos?: boolean
          e_evidencia?: boolean
          effectiveness?: number
          id?: string
          management_unit_id?: string | null
          mit_impact?: number
          mit_probability?: number
          name?: string
          organization_id?: string | null
          risk_id?: string | null
          supervisor?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          annual_cost?: number | null
          code?: string | null
          created_at?: string
          created_by?: string | null
          d_ejecucion?: number
          d_evidencia?: number
          d_finalidad?: number
          d_frecuencia?: number
          d_mejora?: number
          d_responsable?: number
          description?: string
          design?: number
          e_diseno?: boolean
          e_eventos?: boolean
          e_evidencia?: boolean
          effectiveness?: number
          id?: string
          management_unit_id?: string | null
          mit_impact?: number
          mit_probability?: number
          name?: string
          organization_id?: string | null
          risk_id?: string | null
          supervisor?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "controls_management_unit_id_fkey"
            columns: ["management_unit_id"]
            isOneToOne: false
            referencedRelation: "management_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "controls_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "controls_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
        ]
      }
      event_drafts: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          id: string
          organization_id: string
          risk_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          organization_id?: string
          risk_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          organization_id?: string
          risk_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_drafts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_drafts_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
        ]
      }
      event_types: {
        Row: {
          active: boolean
          code: string
          id: string
          level: number
          name: string
          organization_id: string
          parent_category_id: string | null
          parent_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          id?: string
          level: number
          name: string
          organization_id?: string
          parent_category_id?: string | null
          parent_id?: string | null
        }
        Update: {
          active?: boolean
          code?: string
          id?: string
          level?: number
          name?: string
          organization_id?: string
          parent_category_id?: string | null
          parent_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_types_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_types_parent_category_id_fkey"
            columns: ["parent_category_id"]
            isOneToOne: false
            referencedRelation: "risk_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_types_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "event_types"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          area_id: string | null
          assigned_at: string | null
          assigned_name: string | null
          assigned_to: string | null
          category_id: string | null
          created_at: string
          date_known: boolean
          description: string
          effects: NonNullable<Json>
          event_type_id: string | null
          evidence_batch: string | null
          id: string
          loss_amount: number
          occurred_on: string
          occurrence: string | null
          organization_id: string
          process_id: string | null
          process_unknown: boolean
          reported_by: string
          review_note: string | null
          review_outcome: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          risk_id: string | null
        }
        ComputedFields: never
        Insert: {
          area_id?: string | null
          assigned_at?: string | null
          assigned_name?: string | null
          assigned_to?: string | null
          category_id?: string | null
          created_at?: string
          date_known?: boolean
          description: string
          effects?: NonNullable<Json>
          event_type_id?: string | null
          evidence_batch?: string | null
          id?: string
          loss_amount?: number
          occurred_on?: string
          occurrence?: string | null
          organization_id?: string
          process_id?: string | null
          process_unknown?: boolean
          reported_by: string
          review_note?: string | null
          review_outcome?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          risk_id?: string | null
        }
        Update: {
          area_id?: string | null
          assigned_at?: string | null
          assigned_name?: string | null
          assigned_to?: string | null
          category_id?: string | null
          created_at?: string
          date_known?: boolean
          description?: string
          effects?: NonNullable<Json>
          event_type_id?: string | null
          evidence_batch?: string | null
          id?: string
          loss_amount?: number
          occurred_on?: string
          occurrence?: string | null
          organization_id?: string
          process_id?: string | null
          process_unknown?: boolean
          reported_by?: string
          review_note?: string | null
          review_outcome?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          risk_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "events_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "risk_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_event_type_id_fkey"
            columns: ["event_type_id"]
            isOneToOne: false
            referencedRelation: "event_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_process_id_fkey"
            columns: ["process_id"]
            isOneToOne: false
            referencedRelation: "processes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
        ]
      }
      evidence_files: {
        Row: {
          area_id: string | null
          batch: string | null
          created_at: string
          extension: string
          id: string
          note: string | null
          object_path: string
          organization_id: string
          original_name: string
          review: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by_name: string | null
          scan: string | null
          sha256: string | null
          size_bytes: number
          status: string
          status_note: string | null
          uploaded_by: string
          uploaded_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          area_id?: string | null
          batch?: string | null
          created_at?: string
          extension: string
          id?: string
          note?: string | null
          object_path: string
          organization_id: string
          original_name: string
          review?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by_name?: string | null
          scan?: string | null
          sha256?: string | null
          size_bytes: number
          status?: string
          status_note?: string | null
          uploaded_by: string
          uploaded_by_name?: string | null
        }
        Update: {
          area_id?: string | null
          batch?: string | null
          created_at?: string
          extension?: string
          id?: string
          note?: string | null
          object_path?: string
          organization_id?: string
          original_name?: string
          review?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by_name?: string | null
          scan?: string | null
          sha256?: string | null
          size_bytes?: number
          status?: string
          status_note?: string | null
          uploaded_by?: string
          uploaded_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "evidence_files_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_files_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      evidence_links: {
        Row: {
          control_id: string | null
          control_movement_id: string | null
          created_at: string
          event_id: string | null
          evidence_id: string
          id: string
          pending: boolean
          plan_id: string | null
          plan_step_id: string | null
          plan_update_id: string | null
          purpose: string
          risk_change_id: string | null
          risk_id: string | null
          ro_item_id: string | null
          ro_plan_id: string | null
          tp_evaluation_id: string | null
        }
        ComputedFields: never
        Insert: {
          control_id?: string | null
          control_movement_id?: string | null
          created_at?: string
          event_id?: string | null
          evidence_id: string
          id?: string
          pending?: boolean
          plan_id?: string | null
          plan_step_id?: string | null
          plan_update_id?: string | null
          purpose: string
          risk_change_id?: string | null
          risk_id?: string | null
          ro_item_id?: string | null
          ro_plan_id?: string | null
          tp_evaluation_id?: string | null
        }
        Update: {
          control_id?: string | null
          control_movement_id?: string | null
          created_at?: string
          event_id?: string | null
          evidence_id?: string
          id?: string
          pending?: boolean
          plan_id?: string | null
          plan_step_id?: string | null
          plan_update_id?: string | null
          purpose?: string
          risk_change_id?: string | null
          risk_id?: string | null
          ro_item_id?: string | null
          ro_plan_id?: string | null
          tp_evaluation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "evidence_links_control_id_fkey"
            columns: ["control_id"]
            isOneToOne: false
            referencedRelation: "controls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_links_control_movement_id_fkey"
            columns: ["control_movement_id"]
            isOneToOne: false
            referencedRelation: "control_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_links_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_links_evidence_id_fkey"
            columns: ["evidence_id"]
            isOneToOne: false
            referencedRelation: "evidence_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_links_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "action_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_links_plan_step_id_fkey"
            columns: ["plan_step_id"]
            isOneToOne: false
            referencedRelation: "action_plan_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_links_plan_update_id_fkey"
            columns: ["plan_update_id"]
            isOneToOne: false
            referencedRelation: "action_plan_updates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_links_risk_change_id_fkey"
            columns: ["risk_change_id"]
            isOneToOne: false
            referencedRelation: "risk_changes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_links_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_links_ro_item_id_fkey"
            columns: ["ro_item_id"]
            isOneToOne: false
            referencedRelation: "ro_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_links_ro_plan_id_fkey"
            columns: ["ro_plan_id"]
            isOneToOne: false
            referencedRelation: "ro_report_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_links_tp_evaluation_id_fkey"
            columns: ["tp_evaluation_id"]
            isOneToOne: false
            referencedRelation: "tp_evaluations"
            referencedColumns: ["id"]
          },
        ]
      }
      evidence_log: {
        Row: {
          action: string
          actor: string | null
          actor_name: string | null
          created_at: string
          evidence_id: string
          id: number
          note: string | null
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          actor_name?: string | null
          created_at?: string
          evidence_id: string
          id?: never
          note?: string | null
          organization_id: string
        }
        Update: {
          action?: string
          actor?: string | null
          actor_name?: string | null
          created_at?: string
          evidence_id?: string
          id?: never
          note?: string | null
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "evidence_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      evidence_settings: {
        Row: {
          extensions: string[]
          max_files: number
          max_mb: number
          organization_id: string
          required: string[]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          extensions?: string[]
          max_files?: number
          max_mb?: number
          organization_id?: string
          required?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          extensions?: string[]
          max_files?: number
          max_mb?: number
          organization_id?: string
          required?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "evidence_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      impact_categories: {
        Row: {
          id: string
          name: NonNullable<Json>
          organization_id: string
          sort_order: number
          weight: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: NonNullable<Json>
          organization_id?: string
          sort_order?: number
          weight?: number
        }
        Update: {
          id?: string
          name?: NonNullable<Json>
          organization_id?: string
          sort_order?: number
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "impact_categories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      import_mappings: {
        Row: {
          id: string
          kind: string
          organization_id: string
          source: string
          source_key: string
          target_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          kind: string
          organization_id: string
          source: string
          source_key: string
          target_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          kind?: string
          organization_id?: string
          source?: string
          source_key?: string
          target_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "import_mappings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      management_units: {
        Row: {
          active: boolean
          code: string | null
          company_id: string | null
          created_at: string
          id: string
          name: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code?: string | null
          company_id?: string | null
          created_at?: string
          id?: string
          name: string
          organization_id?: string
        }
        Update: {
          active?: boolean
          code?: string | null
          company_id?: string | null
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "management_units_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "management_units_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      matrix_imports: {
        Row: {
          created_at: string
          created_by: string
          created_by_name: string | null
          file_name: string
          id: string
          organization_id: string
          summary: NonNullable<Json>
          undo: NonNullable<Json>
          undone_at: string | null
          undone_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          created_by_name?: string | null
          file_name: string
          id?: string
          organization_id: string
          summary?: NonNullable<Json>
          undo?: NonNullable<Json>
          undone_at?: string | null
          undone_by_name?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          created_by_name?: string | null
          file_name?: string
          id?: string
          organization_id?: string
          summary?: NonNullable<Json>
          undo?: NonNullable<Json>
          undone_at?: string | null
          undone_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matrix_imports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      matrix_update_decisions: {
        Row: {
          applied_at: string | null
          decided_at: string
          decided_by: string
          decided_by_name: string | null
          decision: string
          note: string | null
          organization_id: string
          risk_id: string
          update_id: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          decided_at?: string
          decided_by: string
          decided_by_name?: string | null
          decision: string
          note?: string | null
          organization_id: string
          risk_id: string
          update_id: string
        }
        Update: {
          applied_at?: string | null
          decided_at?: string
          decided_by?: string
          decided_by_name?: string | null
          decision?: string
          note?: string | null
          organization_id?: string
          risk_id?: string
          update_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matrix_update_decisions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matrix_update_decisions_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matrix_update_decisions_update_id_fkey"
            columns: ["update_id"]
            isOneToOne: false
            referencedRelation: "matrix_updates"
            referencedColumns: ["id"]
          },
        ]
      }
      matrix_updates: {
        Row: {
          area_id: string | null
          area_name: string | null
          assigned_at: string | null
          assigned_name: string | null
          assigned_to: string | null
          created_at: string
          id: string
          management_unit_id: string | null
          note: string | null
          organization_id: string
          period: string
          reviewed_at: string | null
          reviewed_by: string | null
          reviewed_by_name: string | null
          risk_ids: string[]
          submitted_by: string
          submitted_by_name: string | null
          total_risks: number
          unit_name: string | null
        }
        ComputedFields: never
        Insert: {
          area_id?: string | null
          area_name?: string | null
          assigned_at?: string | null
          assigned_name?: string | null
          assigned_to?: string | null
          created_at?: string
          id?: string
          management_unit_id?: string | null
          note?: string | null
          organization_id: string
          period: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_name?: string | null
          risk_ids?: string[]
          submitted_by: string
          submitted_by_name?: string | null
          total_risks?: number
          unit_name?: string | null
        }
        Update: {
          area_id?: string | null
          area_name?: string | null
          assigned_at?: string | null
          assigned_name?: string | null
          assigned_to?: string | null
          created_at?: string
          id?: string
          management_unit_id?: string | null
          note?: string | null
          organization_id?: string
          period?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_name?: string | null
          risk_ids?: string[]
          submitted_by?: string
          submitted_by_name?: string | null
          total_risks?: number
          unit_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matrix_updates_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matrix_updates_management_unit_id_fkey"
            columns: ["management_unit_id"]
            isOneToOne: false
            referencedRelation: "management_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matrix_updates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          archived_at: string | null
          created_at: string
          event_id: string | null
          id: string
          kind: string
          matrix_update_id: string | null
          message: string
          read: boolean
          risk_id: string | null
          ro_report_id: string | null
          taken_by_name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          kind: string
          matrix_update_id?: string | null
          message: string
          read?: boolean
          risk_id?: string | null
          ro_report_id?: string | null
          taken_by_name?: string | null
          user_id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          kind?: string
          matrix_update_id?: string | null
          message?: string
          read?: boolean
          risk_id?: string | null
          ro_report_id?: string | null
          taken_by_name?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_matrix_update_id_fkey"
            columns: ["matrix_update_id"]
            isOneToOne: false
            referencedRelation: "matrix_updates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_ro_report_id_fkey"
            columns: ["ro_report_id"]
            isOneToOne: false
            referencedRelation: "ro_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invitations: {
        Row: {
          accepted_at: string | null
          area_id: string | null
          created_at: string
          email: string
          id: string
          invited_by: string | null
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          area_id?: string | null
          created_at?: string
          email: string
          id?: string
          invited_by?: string | null
          organization_id: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          accepted_at?: string | null
          area_id?: string | null
          created_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          organization_id?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitations_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          area_id: string | null
          created_at: string
          id: string
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          area_id?: string | null
          created_at?: string
          id?: string
          organization_id: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          area_id?: string | null
          created_at?: string
          id?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          companies_enabled: boolean
          created_at: string
          created_by: string | null
          id: string
          name: string
          password_max_age_days: number | null
          template: string
        }
        ComputedFields: never
        Insert: {
          companies_enabled?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          password_max_age_days?: number | null
          template?: string
        }
        Update: {
          companies_enabled?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          password_max_age_days?: number | null
          template?: string
        }
        Relationships: []
      }
      processes: {
        Row: {
          active: boolean
          area_id: string | null
          code: string | null
          created_at: string
          id: string
          management_unit_id: string | null
          name: string
          old_code: string | null
          organization_id: string
          source_unit: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          area_id?: string | null
          code?: string | null
          created_at?: string
          id?: string
          management_unit_id?: string | null
          name: string
          old_code?: string | null
          organization_id?: string
          source_unit?: string | null
        }
        Update: {
          active?: boolean
          area_id?: string | null
          code?: string | null
          created_at?: string
          id?: string
          management_unit_id?: string | null
          name?: string
          old_code?: string | null
          organization_id?: string
          source_unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "processes_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processes_management_unit_id_fkey"
            columns: ["management_unit_id"]
            isOneToOne: false
            referencedRelation: "management_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          area_id: string | null
          created_at: string
          current_org_id: string | null
          email: string | null
          full_name: string | null
          id: string
          password_changed_at: string
        }
        ComputedFields: never
        Insert: {
          area_id?: string | null
          created_at?: string
          current_org_id?: string | null
          email?: string | null
          full_name?: string | null
          id: string
          password_changed_at?: string
        }
        Update: {
          area_id?: string | null
          created_at?: string
          current_org_id?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          password_changed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_current_org_id_fkey"
            columns: ["current_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      risk_categories: {
        Row: {
          id: string
          name: NonNullable<Json>
          organization_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: NonNullable<Json>
          organization_id?: string
          sort_order?: number
        }
        Update: {
          id?: string
          name?: NonNullable<Json>
          organization_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "risk_categories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      risk_changes: {
        Row: {
          changed_by: string
          changed_by_name: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          reason: string
          risk_id: string
          snapshot: Json | null
          summary: string
        }
        ComputedFields: never
        Insert: {
          changed_by: string
          changed_by_name?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          reason: string
          risk_id: string
          snapshot?: Json | null
          summary?: string
        }
        Update: {
          changed_by?: string
          changed_by_name?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          reason?: string
          risk_id?: string
          snapshot?: Json | null
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "risk_changes_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
        ]
      }
      risk_controls: {
        Row: {
          cdc_f_saved: number | null
          cdc_i_saved: number | null
          control_id: string
          created_at: string
          risk_id: string
        }
        ComputedFields: never
        Insert: {
          cdc_f_saved?: number | null
          cdc_i_saved?: number | null
          control_id: string
          created_at?: string
          risk_id: string
        }
        Update: {
          cdc_f_saved?: number | null
          cdc_i_saved?: number | null
          control_id?: string
          created_at?: string
          risk_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "risk_controls_control_id_fkey"
            columns: ["control_id"]
            isOneToOne: false
            referencedRelation: "controls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risk_controls_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
        ]
      }
      risk_factors: {
        Row: {
          active: boolean
          id: string
          name: string
          organization_id: string
          ro_code: string | null
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id?: string
          name: string
          organization_id?: string
          ro_code?: string | null
          sort_order?: number
        }
        Update: {
          active?: boolean
          id?: string
          name?: string
          organization_id?: string
          ro_code?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "risk_factors_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      risk_processes: {
        Row: {
          process_id: string
          risk_id: string
        }
        ComputedFields: never
        Insert: {
          process_id: string
          risk_id: string
        }
        Update: {
          process_id?: string
          risk_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "risk_processes_process_id_fkey"
            columns: ["process_id"]
            isOneToOne: false
            referencedRelation: "processes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risk_processes_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
        ]
      }
      risk_types: {
        Row: {
          active: boolean
          code_prefix: string | null
          id: string
          name: NonNullable<Json>
          organization_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code_prefix?: string | null
          id?: string
          name: NonNullable<Json>
          organization_id?: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          code_prefix?: string | null
          id?: string
          name?: NonNullable<Json>
          organization_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "risk_types_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      risks: {
        Row: {
          activity: string
          archive_reason: string | null
          archived_at: string | null
          area_id: string | null
          assigned_at: string | null
          assigned_name: string | null
          assigned_to: string | null
          business_line_id: string | null
          category_id: string | null
          cause: string
          change_reason: string | null
          code: number | null
          consequence: string
          created_at: string
          created_by: string
          event_type_id: string | null
          external_code: string | null
          factor_id: string | null
          id: string
          impacts: NonNullable<Json>
          import_source: Json | null
          management_unit_id: string | null
          merged_into: string | null
          method_id: string | null
          needs_review: boolean
          organization_id: string
          probability: number
          process_id: string | null
          risk: string
          risk_type_id: string | null
          status: Database["public"]["Enums"]["risk_status"]
          treatment: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activity?: string
          archive_reason?: string | null
          archived_at?: string | null
          area_id?: string | null
          assigned_at?: string | null
          assigned_name?: string | null
          assigned_to?: string | null
          business_line_id?: string | null
          category_id?: string | null
          cause?: string
          change_reason?: string | null
          code?: number | null
          consequence?: string
          created_at?: string
          created_by: string
          event_type_id?: string | null
          external_code?: string | null
          factor_id?: string | null
          id?: string
          impacts?: NonNullable<Json>
          import_source?: Json | null
          management_unit_id?: string | null
          merged_into?: string | null
          method_id?: string | null
          needs_review?: boolean
          organization_id?: string
          probability?: number
          process_id?: string | null
          risk?: string
          risk_type_id?: string | null
          status?: Database["public"]["Enums"]["risk_status"]
          treatment?: string | null
          updated_at?: string
        }
        Update: {
          activity?: string
          archive_reason?: string | null
          archived_at?: string | null
          area_id?: string | null
          assigned_at?: string | null
          assigned_name?: string | null
          assigned_to?: string | null
          business_line_id?: string | null
          category_id?: string | null
          cause?: string
          change_reason?: string | null
          code?: number | null
          consequence?: string
          created_at?: string
          created_by?: string
          event_type_id?: string | null
          external_code?: string | null
          factor_id?: string | null
          id?: string
          impacts?: NonNullable<Json>
          import_source?: Json | null
          management_unit_id?: string | null
          merged_into?: string | null
          method_id?: string | null
          needs_review?: boolean
          organization_id?: string
          probability?: number
          process_id?: string | null
          risk?: string
          risk_type_id?: string | null
          status?: Database["public"]["Enums"]["risk_status"]
          treatment?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "risks_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_business_line_id_fkey"
            columns: ["business_line_id"]
            isOneToOne: false
            referencedRelation: "business_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "risk_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_event_type_id_fkey"
            columns: ["event_type_id"]
            isOneToOne: false
            referencedRelation: "event_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_factor_id_fkey"
            columns: ["factor_id"]
            isOneToOne: false
            referencedRelation: "risk_factors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_management_unit_id_fkey"
            columns: ["management_unit_id"]
            isOneToOne: false
            referencedRelation: "management_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_method_id_fkey"
            columns: ["method_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_process_id_fkey"
            columns: ["process_id"]
            isOneToOne: false
            referencedRelation: "processes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "risks_risk_type_id_fkey"
            columns: ["risk_type_id"]
            isOneToOne: false
            referencedRelation: "risk_types"
            referencedColumns: ["id"]
          },
        ]
      }
      ro_business_line_map: {
        Row: {
          auto: boolean
          business_line_id: string
          code: string
          kind: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          auto?: boolean
          business_line_id: string
          code: string
          kind?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          auto?: boolean
          business_line_id?: string
          code?: string
          kind?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ro_business_line_map_business_line_id_fkey"
            columns: ["business_line_id"]
            isOneToOne: true
            referencedRelation: "business_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_business_line_map_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_business_line_map_organization_id_kind_code_fkey"
            columns: ["organization_id", "kind", "code"]
            isOneToOne: false
            referencedRelation: "ro_catalog"
            referencedColumns: ["organization_id", "kind", "code"]
          },
        ]
      }
      ro_catalog: {
        Row: {
          active: boolean
          code: string
          id: string
          kind: string
          label: string
          organization_id: string
          parent_code: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          id?: string
          kind: string
          label: string
          organization_id?: string
          parent_code?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          code?: string
          id?: string
          kind?: string
          label?: string
          organization_id?: string
          parent_code?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ro_catalog_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ro_items: {
        Row: {
          base: Json
          base_hash: string
          change_checked: boolean
          declaration: string | null
          disposition: string | null
          events: Json
          id: string
          justification: string | null
          no_changes_confirmed: boolean
          note: string | null
          proposal: Json | null
          report_id: string
          result_risk_id: string | null
          rev: number
          review: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by_name: string | null
          risk_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base: Json
          base_hash: string
          change_checked?: boolean
          declaration?: string | null
          disposition?: string | null
          events?: Json
          id?: string
          justification?: string | null
          no_changes_confirmed?: boolean
          note?: string | null
          proposal?: Json | null
          report_id: string
          result_risk_id?: string | null
          rev?: number
          review?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by_name?: string | null
          risk_id: string
          updated_at?: string
        }
        Update: {
          base?: Json
          base_hash?: string
          change_checked?: boolean
          declaration?: string | null
          disposition?: string | null
          events?: Json
          id?: string
          justification?: string | null
          no_changes_confirmed?: boolean
          note?: string | null
          proposal?: Json | null
          report_id?: string
          result_risk_id?: string | null
          rev?: number
          review?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by_name?: string | null
          risk_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ro_items_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "ro_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_items_result_risk_id_fkey"
            columns: ["result_risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_items_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
        ]
      }
      ro_periods: {
        Row: {
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          open: boolean
          organization_id: string
          period: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          open?: boolean
          organization_id: string
          period: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          open?: boolean
          organization_id?: string
          period?: string
        }
        Relationships: [
          {
            foreignKeyName: "ro_periods_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ro_plan_links: {
        Row: {
          created_at: string
          created_by: string | null
          plan_id: string
          risk_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          plan_id: string
          risk_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          plan_id?: string
          risk_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ro_plan_links_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "action_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_plan_links_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
        ]
      }
      ro_records: {
        Row: {
          area_id: string | null
          class: string
          code: string
          currency: string | null
          data: Json
          event_id: string | null
          gross: number | null
          id: string
          item_id: string
          management_unit_id: string | null
          net: number | null
          organization_id: string
          period: string
          recovered_cover: number | null
          recovered_other: number | null
          report_id: string
          reported_by: string
          risk_id: string
          source_risk_id: string
          validated_at: string
          validated_by: string
          validated_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          area_id?: string | null
          class: string
          code: string
          currency?: string | null
          data: Json
          event_id?: string | null
          gross?: number | null
          id?: string
          item_id: string
          management_unit_id?: string | null
          net?: number | null
          organization_id: string
          period: string
          recovered_cover?: number | null
          recovered_other?: number | null
          report_id: string
          reported_by: string
          risk_id: string
          source_risk_id: string
          validated_at?: string
          validated_by: string
          validated_by_name?: string | null
        }
        Update: {
          area_id?: string | null
          class?: string
          code?: string
          currency?: string | null
          data?: Json
          event_id?: string | null
          gross?: number | null
          id?: string
          item_id?: string
          management_unit_id?: string | null
          net?: number | null
          organization_id?: string
          period?: string
          recovered_cover?: number | null
          recovered_other?: number | null
          report_id?: string
          reported_by?: string
          risk_id?: string
          source_risk_id?: string
          validated_at?: string
          validated_by?: string
          validated_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ro_records_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_records_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "ro_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_records_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_records_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "ro_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_records_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_records_source_risk_id_fkey"
            columns: ["source_risk_id"]
            isOneToOne: false
            referencedRelation: "risks"
            referencedColumns: ["id"]
          },
        ]
      }
      ro_report_log: {
        Row: {
          action: string
          actor: string | null
          actor_name: string | null
          created_at: string
          id: number
          item_id: string | null
          note: string | null
          organization_id: string
          period: string | null
          report_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          actor_name?: string | null
          created_at?: string
          id?: never
          item_id?: string | null
          note?: string | null
          organization_id: string
          period?: string | null
          report_id?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          actor_name?: string | null
          created_at?: string
          id?: never
          item_id?: string | null
          note?: string | null
          organization_id?: string
          period?: string | null
          report_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ro_report_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ro_report_plans: {
        Row: {
          base: Json
          id: string
          note: string | null
          plan_id: string
          report_id: string
          rev: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base: Json
          id?: string
          note?: string | null
          plan_id: string
          report_id: string
          rev?: number
          status: string
          updated_at?: string
        }
        Update: {
          base?: Json
          id?: string
          note?: string | null
          plan_id?: string
          report_id?: string
          rev?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ro_report_plans_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "action_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_report_plans_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "ro_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      ro_reporting_units: {
        Row: {
          created_at: string
          created_by: string | null
          management_unit_id: string
          organization_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          management_unit_id: string
          organization_id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          management_unit_id?: string
          organization_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ro_reporting_units_management_unit_id_fkey"
            columns: ["management_unit_id"]
            isOneToOne: false
            referencedRelation: "management_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_reporting_units_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ro_reports: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          approved_by_name: string | null
          area_id: string | null
          area_name: string | null
          created_at: string
          first_submitted_at: string | null
          id: string
          late: boolean
          late_at: string | null
          management_unit_id: string | null
          organization_id: string
          period: string
          review_note: string | null
          reviewer_id: string | null
          reviewer_name: string | null
          status: string
          submitted_at: string | null
          unit_name: string | null
          updated_at: string
          user_id: string
          user_name: string | null
          whole_unit: boolean
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          area_id?: string | null
          area_name?: string | null
          created_at?: string
          first_submitted_at?: string | null
          id?: string
          late?: boolean
          late_at?: string | null
          management_unit_id?: string | null
          organization_id: string
          period: string
          review_note?: string | null
          reviewer_id?: string | null
          reviewer_name?: string | null
          status?: string
          submitted_at?: string | null
          unit_name?: string | null
          updated_at?: string
          user_id: string
          user_name?: string | null
          whole_unit?: boolean
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          area_id?: string | null
          area_name?: string | null
          created_at?: string
          first_submitted_at?: string | null
          id?: string
          late?: boolean
          late_at?: string | null
          management_unit_id?: string | null
          organization_id?: string
          period?: string
          review_note?: string | null
          reviewer_id?: string | null
          reviewer_name?: string | null
          status?: string
          submitted_at?: string | null
          unit_name?: string | null
          updated_at?: string
          user_id?: string
          user_name?: string | null
          whole_unit?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "ro_reports_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_reports_management_unit_id_fkey"
            columns: ["management_unit_id"]
            isOneToOne: false
            referencedRelation: "management_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_reports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      scale_set_changes: {
        Row: {
          after: NonNullable<Json>
          before: Json | null
          changed_by: string | null
          changed_by_name: string | null
          company_id: string
          created_at: string
          id: string
          note: string | null
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          after: NonNullable<Json>
          before?: Json | null
          changed_by?: string | null
          changed_by_name?: string | null
          company_id: string
          created_at?: string
          id?: string
          note?: string | null
          organization_id: string
        }
        Update: {
          after?: NonNullable<Json>
          before?: Json | null
          changed_by?: string | null
          changed_by_name?: string | null
          company_id?: string
          created_at?: string
          id?: string
          note?: string | null
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scale_set_changes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scale_set_changes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      scale_sets: {
        Row: {
          company_id: string
          config: NonNullable<Json>
          id: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          config: NonNullable<Json>
          id?: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string
          config?: NonNullable<Json>
          id?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "scale_sets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scale_sets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      tp_evaluations: {
        Row: {
          amount: number | null
          applicability: string
          capacity: Json
          class_key: string | null
          class_name: string | null
          completed_at: string | null
          completed_by: string | null
          completed_by_name: string | null
          conclusions: string | null
          conditions: string | null
          contingency: Json
          created_at: string
          created_by: string | null
          created_by_name: string | null
          evaluated_on: string | null
          evaluation_type: string | null
          evaluator: string | null
          filter: Json
          filter_note: string | null
          follow_up: string | null
          id: string
          management_unit_id: string
          measures: Json
          next_review: string | null
          number: number
          organization_id: string
          params_id: string
          prepared_by: string | null
          provider_id: string | null
          provider_name: string | null
          ratings: Json
          rev: number
          scope: string | null
          score: number | null
          service_id: string
          service_name: string
          service_type: string | null
          status: string
          term: string | null
          unit_name: string
          updated_at: string
          validated_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          applicability?: string
          capacity?: Json
          class_key?: string | null
          class_name?: string | null
          completed_at?: string | null
          completed_by?: string | null
          completed_by_name?: string | null
          conclusions?: string | null
          conditions?: string | null
          contingency?: Json
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          evaluated_on?: string | null
          evaluation_type?: string | null
          evaluator?: string | null
          filter?: Json
          filter_note?: string | null
          follow_up?: string | null
          id?: string
          management_unit_id: string
          measures?: Json
          next_review?: string | null
          number: number
          organization_id: string
          params_id: string
          prepared_by?: string | null
          provider_id?: string | null
          provider_name?: string | null
          ratings?: Json
          rev?: number
          scope?: string | null
          score?: number | null
          service_id: string
          service_name: string
          service_type?: string | null
          status?: string
          term?: string | null
          unit_name: string
          updated_at?: string
          validated_by?: string | null
        }
        Update: {
          amount?: number | null
          applicability?: string
          capacity?: Json
          class_key?: string | null
          class_name?: string | null
          completed_at?: string | null
          completed_by?: string | null
          completed_by_name?: string | null
          conclusions?: string | null
          conditions?: string | null
          contingency?: Json
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          evaluated_on?: string | null
          evaluation_type?: string | null
          evaluator?: string | null
          filter?: Json
          filter_note?: string | null
          follow_up?: string | null
          id?: string
          management_unit_id?: string
          measures?: Json
          next_review?: string | null
          number?: number
          organization_id?: string
          params_id?: string
          prepared_by?: string | null
          provider_id?: string | null
          provider_name?: string | null
          ratings?: Json
          rev?: number
          scope?: string | null
          score?: number | null
          service_id?: string
          service_name?: string
          service_type?: string | null
          status?: string
          term?: string | null
          unit_name?: string
          updated_at?: string
          validated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tp_evaluations_management_unit_id_fkey"
            columns: ["management_unit_id"]
            isOneToOne: false
            referencedRelation: "management_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tp_evaluations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tp_evaluations_params_id_fkey"
            columns: ["params_id"]
            isOneToOne: false
            referencedRelation: "tp_params"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tp_evaluations_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "tp_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tp_evaluations_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "tp_services"
            referencedColumns: ["id"]
          },
        ]
      }
      tp_log: {
        Row: {
          action: string
          actor: string | null
          actor_name: string | null
          changes: Json
          created_at: string
          evaluation_id: string | null
          id: number
          note: string | null
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          actor_name?: string | null
          changes?: Json
          created_at?: string
          evaluation_id?: string | null
          id?: never
          note?: string | null
          organization_id: string
        }
        Update: {
          action?: string
          actor?: string | null
          actor_name?: string | null
          changes?: Json
          created_at?: string
          evaluation_id?: string | null
          id?: never
          note?: string | null
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tp_log_evaluation_id_fkey"
            columns: ["evaluation_id"]
            isOneToOne: false
            referencedRelation: "tp_evaluations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tp_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      tp_params: {
        Row: {
          created_at: string
          created_by: string | null
          created_by_name: string | null
          data: Json
          id: string
          note: string
          organization_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          data: Json
          id?: string
          note: string
          organization_id: string
          version: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          data?: Json
          id?: string
          note?: string
          organization_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "tp_params_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      tp_providers: {
        Row: {
          created_at: string
          id: string
          name: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          organization_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tp_providers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      tp_services: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          management_unit_id: string
          name: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          management_unit_id: string
          name: string
          organization_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          management_unit_id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tp_services_management_unit_id_fkey"
            columns: ["management_unit_id"]
            isOneToOne: false
            referencedRelation: "management_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tp_services_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      access_action: {
        Args: { p_action: string; p_user: string }
        Returns: string
      }
      add_control_movement: {
        Args: {
          p_control: string
          p_date: string
          p_kind: string
          p_note: string
          p_result?: string
        }
        Returns: string
      }
      add_member_by_email: {
        Args: {
          _area: string
          _email: string
          _role: Database["public"]["Enums"]["app_role"]
        }
        Returns: boolean
      }
      add_plan_steps: {
        Args: { p_plan: string; p_steps: Json }
        Returns: number
      }
      apply_invitations: {
        Args: { _email: string; _user: string }
        Returns: undefined
      }
      apply_matrix_update: { Args: { p_update: string }; Returns: Json }
      assign_item: {
        Args: { p_id: string; p_kind: string; p_user: string }
        Returns: undefined
      }
      assign_text: {
        Args: { _actor: string; _new: string; _old: string; _self: boolean }
        Returns: string
      }
      clean_text: { Args: { _t: string }; Returns: string }
      closest_name: {
        Args: { _names: string[]; _needle: string }
        Returns: string
      }
      companies_enabled: { Args: Record<PropertyKey, never>; Returns: boolean }
      control_label: { Args: { _key: string; _lvl?: number }; Returns: string }
      control_usage: {
        Args: Record<PropertyKey, never>
        Returns: {
          control_id: string
          risks: number
        }[]
      }
      create_action_plan: {
        Args: {
          p_control?: string
          p_description: string
          p_due?: string
          p_note?: string
          p_responsible?: string
          p_risk: string
        }
        Returns: string
      }
      create_action_plan_with_steps: {
        Args: {
          p_control?: string
          p_description: string
          p_due?: string
          p_note?: string
          p_responsible?: string
          p_risk: string
          p_steps?: Json
        }
        Returns: string
      }
      create_company: {
        Args: { p_copy_from?: string; p_name: string }
        Returns: string
      }
      create_organization: {
        Args: { _name: string; _template?: string }
        Returns: string
      }
      current_org_id: { Args: Record<PropertyKey, never>; Returns: string }
      decide_matrix_update: {
        Args: {
          p_decision: string
          p_note?: string
          p_risk: string
          p_update: string
        }
        Returns: undefined
      }
      default_scale_config: { Args: Record<PropertyKey, never>; Returns: Json }
      event_type_level1: {
        Args: { _et: string; _org: string }
        Returns: string
      }
      evidence_begin: {
        Args: {
          p_kind: string
          p_name: string
          p_note?: string
          p_purpose: string
          p_size: number
          p_step?: string
          p_target: string
        }
        Returns: {
          id: string
          object_path: string
        }[]
      }
      evidence_config: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      evidence_discard: {
        Args: {
          p_id: string
        }
        Returns: string
      }
      evidence_finish: {
        Args: {
          p_id: string
          p_note?: string
          p_scan?: string
          p_sha256?: string
          p_status: string
        }
        Returns: undefined
      }
      evidence_open: {
        Args: {
          p_id: string
        }
        Returns: {
          extension: string
          object_path: string
          original_name: string
          sha256: string
        }[]
      }
      evidence_rescan: {
        Args: {
          p_id: string
        }
        Returns: {
          object_path: string
        }[]
      }
      evidence_review: {
        Args: {
          p_id: string
          p_note?: string
          p_review: string
        }
        Returns: undefined
      }
      evidence_void: {
        Args: {
          p_id: string
          p_reason: string
        }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      home_org_id: { Args: Record<PropertyKey, never>; Returns: string }
      home_org_set: { Args: Record<PropertyKey, never>; Returns: boolean }
      import_business_lines: {
        Args: { p_dry_run?: boolean; p_rows: Json }
        Returns: Json
      }
      import_event_types: {
        Args: { p_dry_run?: boolean; p_rows: Json }
        Returns: Json
      }
      import_management_units: {
        Args: { p_dry_run?: boolean; p_rows: Json }
        Returns: Json
      }
      import_matrix: {
        Args: { p_data: Json; p_dry_run?: boolean }
        Returns: Json
      }
      import_procedures: {
        Args: { p_dry_run?: boolean; p_rows: Json }
        Returns: Json
      }
      insert_plan_steps: {
        Args: { p_plan: string; p_steps: Json }
        Returns: number
      }
      is_org_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_org_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      item_taken: {
        Args: { _by: string; _id: string; _kind: string; _name: string }
        Returns: undefined
      }
      matrix_update_taken: {
        Args: { _by: string; _name: string; _update: string }
        Returns: undefined
      }
      name_similarity: { Args: { _a: string; _b: string }; Returns: number }
      norm_name: { Args: { _t: string }; Returns: string }
      password_expired: { Args: Record<PropertyKey, never>; Returns: boolean }
      password_status: { Args: Record<PropertyKey, never>; Returns: Json }
      provision_user_orgs: { Args: { _user: string }; Returns: undefined }
      reset_demo_data: { Args: Record<PropertyKey, never>; Returns: undefined }
      review_event: {
        Args: {
          p_event: string
          p_event_type?: string
          p_note: string
          p_outcome: string
          p_risk?: string
        }
        Returns: undefined
      }
      risk_scale:
        | { Args: { _org: string; _unit: string }; Returns: Json }
        | {
            Args: { _method: string; _org: string; _unit: string }
            Returns: Json
          }
      ro_accept_pt: {
        Args: {
          p_report: string
        }
        Returns: number
      }
      ro_approve: {
        Args: {
          p_report: string
        }
        Returns: number
      }
      ro_cancel: {
        Args: {
          p_report: string
        }
        Returns: string[]
      }
      ro_mark_pt: {
        Args: {
          p_report: string
        }
        Returns: number
      }
      ro_problems: {
        Args: {
          p_report: string
          p_stage?: string
        }
        Returns: {
          item_id: string
          plan_row_id: string
          problem: string
        }[]
      }
      ro_rebase_item: {
        Args: {
          p_item: string
        }
        Returns: undefined
      }
      ro_return: {
        Args: {
          p_note: string
          p_report: string
        }
        Returns: undefined
      }
      ro_review_item: {
        Args: {
          p_change_checked?: boolean
          p_item: string
          p_note?: string
          p_rev: number
          p_review: string
        }
        Returns: undefined
      }
      ro_save_item: {
        Args: {
          p_data: Json
          p_item: string
          p_rev: number
        }
        Returns: number
      }
      ro_save_plan: {
        Args: {
          p_id: string
          p_note: string
          p_rev: number
          p_status: string
        }
        Returns: number
      }
      ro_set_period: {
        Args: {
          p_open: boolean
          p_period: string
        }
        Returns: undefined
      }
      ro_start: {
        Args: {
          p_period: string
        }
        Returns: string
      }
      ro_submit: {
        Args: {
          p_accept_late?: boolean
          p_report: string
        }
        Returns: undefined
      }
      ro_take: {
        Args: {
          p_report: string
        }
        Returns: undefined
      }
      save_control: {
        Args: {
          p_control?: string
          p_fields?: Json
          p_reason?: string
        }
        Returns: string
      }
      save_risk: {
        Args: {
          p_clear_review?: boolean
          p_controls?: Json
          p_fields?: Json
          p_reason?: string
          p_risk?: string
          p_status?: Database["public"]["Enums"]["risk_status"]
        }
        Returns: {
          code: number
          id: string
        }[]
      }
      save_scale_set: {
        Args: { p_company: string; p_config: Json; p_note?: string }
        Returns: undefined
      }
      scale_config_error: { Args: { c: Json }; Returns: string }
      seed_bank_reference: { Args: { _org: string }; Returns: undefined }
      seed_demo: {
        Args: { _org: string; _template: string; _user: string }
        Returns: undefined
      }
      seed_method: { Args: { _org: string }; Returns: undefined }
      seed_plan: {
        Args: {
          _control: string
          _desc: string
          _due: string
          _note: string
          _org: string
          _risk: string
          _status: string
          _user: string
        }
        Returns: undefined
      }
      seed_reference: { Args: { _org: string }; Returns: undefined }
      seed_risk: {
        Args: {
          _act: string
          _area: string
          _cat: string
          _cause: string
          _cons: string
          _controls: Json
          _imp: number[]
          _org: string
          _prob: number
          _proc: string
          _risk: string
          _status: Database["public"]["Enums"]["risk_status"]
          _user: string
        }
        Returns: string
      }
      seed_sample_catalogs: { Args: { _org: string }; Returns: undefined }
      seed_unit: { Args: { _name: string; _org: string }; Returns: string }
      set_default_company: { Args: { p_company: string }; Returns: undefined }
      set_home_organization: { Args: { p_org: string }; Returns: undefined }
      set_plan_risks: {
        Args: {
          p_plan: string
          p_risks: string[]
        }
        Returns: undefined
      }
      set_plan_step: {
        Args: { p_action: string; p_note?: string; p_step: string }
        Returns: undefined
      }
      submit_matrix_update: {
        Args: { p_changes?: Json; p_note?: string; p_period: string }
        Returns: string
      }
      sync_risk_processes: {
        Args: { p_ids: Json; p_risk: string }
        Returns: Json
      }
      take_item: { Args: { p_id: string; p_kind: string }; Returns: undefined }
      tp_cancel: {
        Args: {
          p_id: string
          p_note: string
        }
        Returns: undefined
      }
      tp_complete: {
        Args: {
          p_id: string
          p_rev: number
        }
        Returns: undefined
      }
      tp_my_unit: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      tp_reevaluate: {
        Args: {
          p_id: string
        }
        Returns: string
      }
      tp_save: {
        Args: {
          p_data: Json
          p_id: string
          p_rev: number
        }
        Returns: number
      }
      tp_save_params: {
        Args: {
          p_base: string
          p_data: Json
          p_note: string
        }
        Returns: string
      }
      tp_start: {
        Args: {
          p_provider?: string
          p_service: string
          p_type?: string
          p_unit: string
        }
        Returns: string
      }
      tp_use_params: {
        Args: {
          p_id: string
          p_rev: number
        }
        Returns: undefined
      }
      undo_matrix_import: { Args: { p_import: string }; Returns: undefined }
      update_action_plan: {
        Args: {
          p_due?: string
          p_note: string
          p_plan: string
          p_status: string
        }
        Returns: undefined
      }
      update_procedure: {
        Args: { p_action?: string; p_fields: Json; p_process: string }
        Returns: Json
      }
      use_calculated_coverage: {
        Args: { p_control?: string; p_reason: string; p_risk?: string }
        Returns: number
      }
      user_area_id: { Args: Record<PropertyKey, never>; Returns: string }
      user_org_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
    }
    Enums: {
      app_role: "admin" | "owner" | "analyst"
      risk_status: "borrador" | "enviado" | "validado"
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
    Enums: {
      app_role: ["admin", "owner", "analyst"],
      risk_status: ["borrador", "enviado", "validado"],
    },
  },
} as const
