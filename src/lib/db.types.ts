// This file was auto-generated. Do not edit.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      ai_usage: {
        Row: {
          company_id: string
          count: number
          day: string
          kind: string
          user_id: string
        }
        Insert: {
          company_id: string
          count?: number
          day?: string
          kind: string
          user_id: string
        }
        Update: {
          company_id?: string
          count?: number
          day?: string
          kind?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      assignments: {
        Row: {
          assigned_by: string
          company_id: string
          completed_at: string | null
          created_at: string
          due_on: string | null
          employee_id: string
          id: string
          max_attempts: number | null
          persona_id: string
          protected: boolean
        }
        Insert: {
          assigned_by?: string
          company_id: string
          completed_at?: string | null
          created_at?: string
          due_on?: string | null
          employee_id: string
          id?: string
          max_attempts?: number | null
          persona_id: string
          protected?: boolean
        }
        Update: {
          assigned_by?: string
          company_id?: string
          completed_at?: string | null
          created_at?: string
          due_on?: string | null
          employee_id?: string
          id?: string
          max_attempts?: number | null
          persona_id?: string
          protected?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "assignments_company_id_employee_id_fkey"
            columns: ["company_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["company_id", "user_id"]
          },
          {
            foreignKeyName: "assignments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_persona_id_company_id_fkey"
            columns: ["persona_id", "company_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "company_id"]
          },
        ]
      }
      billing_accounts: {
        Row: {
          am_plan: string | null
          company_id: string
          created_at: string
          manual: boolean
          period_ends_at: string | null
          synced_at: string | null
        }
        Insert: {
          am_plan?: string | null
          company_id: string
          created_at?: string
          manual?: boolean
          period_ends_at?: string | null
          synced_at?: string | null
        }
        Update: {
          am_plan?: string | null
          company_id?: string
          created_at?: string
          manual?: boolean
          period_ends_at?: string | null
          synced_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_seat_reports: {
        Row: {
          company_id: string
          period_key: string
          reported_at: string
          user_id: string
        }
        Insert: {
          company_id: string
          period_key: string
          reported_at?: string
          user_id: string
        }
        Update: {
          company_id?: string
          period_key?: string
          reported_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_seat_reports_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          created_at: string
          created_by: string
          id: string
          is_demo: boolean
          name: string
          plan_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
          is_demo?: boolean
          name: string
          plan_id?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          is_demo?: boolean
          name?: string
          plan_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "companies_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "pricing_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      compliance_reviews: {
        Row: {
          company_id: string
          reason: string
          reviewed_at: string
          reviewed_by: string
          rule_index: number
          session_id: string
          verdict: string
        }
        Insert: {
          company_id: string
          reason: string
          reviewed_at?: string
          reviewed_by?: string
          rule_index: number
          session_id: string
          verdict: string
        }
        Update: {
          company_id?: string
          reason?: string
          reviewed_at?: string
          reviewed_by?: string
          rule_index?: number
          session_id?: string
          verdict?: string
        }
        Relationships: [
          {
            foreignKeyName: "compliance_reviews_session_id_company_id_fkey"
            columns: ["session_id", "company_id"]
            isOneToOne: false
            referencedRelation: "practice_sessions"
            referencedColumns: ["id", "company_id"]
          },
        ]
      }
      invites: {
        Row: {
          company_id: string
          created_at: string
          created_by: string
          expires_at: string
          id: string
          revoked_at: string | null
          token: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          revoked_at?: string | null
          token?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          revoked_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "invites_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      members: {
        Row: {
          company_id: string
          display_name: string
          email: string
          joined_at: string
          protected: boolean
          role: string
          user_id: string
        }
        Insert: {
          company_id: string
          display_name?: string
          email?: string
          joined_at?: string
          protected?: boolean
          role: string
          user_id: string
        }
        Update: {
          company_id?: string
          display_name?: string
          email?: string
          joined_at?: string
          protected?: boolean
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "members_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          company_id: string
          created_at: string
          employee_id: string
          id: number
          seq: number
          session_id: string
          speaker: string
          text: string
        }
        Insert: {
          company_id: string
          created_at?: string
          employee_id: string
          id?: never
          seq: number
          session_id: string
          speaker: string
          text: string
        }
        Update: {
          company_id?: string
          created_at?: string
          employee_id?: string
          id?: never
          seq?: number
          session_id?: string
          speaker?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_session_id_company_id_fkey"
            columns: ["session_id", "company_id"]
            isOneToOne: false
            referencedRelation: "practice_sessions"
            referencedColumns: ["id", "company_id"]
          },
        ]
      }
      persona_secrets: {
        Row: {
          company_id: string
          instructions: string
          persona_id: string
          updated_at: string
        }
        Insert: {
          company_id: string
          instructions: string
          persona_id: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          instructions?: string
          persona_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "persona_secrets_persona_id_company_id_fkey"
            columns: ["persona_id", "company_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "company_id"]
          },
        ]
      }
      personas: {
        Row: {
          archived_at: string | null
          briefing: string
          call_minutes: number
          company_id: string
          compliance: Json
          created_at: string
          created_by: string
          demo_key: string | null
          difficulty: string
          id: string
          max_attempts: number | null
          pass_mark: number
          persona_name: string
          persona_role: string
          protected: boolean
          rubric: Json
          title: string
          updated_at: string
          voice: string
        }
        Insert: {
          archived_at?: string | null
          briefing: string
          call_minutes?: number
          company_id: string
          compliance?: Json
          created_at?: string
          created_by?: string
          demo_key?: string | null
          difficulty?: string
          id?: string
          max_attempts?: number | null
          pass_mark?: number
          persona_name: string
          persona_role: string
          protected?: boolean
          rubric: Json
          title: string
          updated_at?: string
          voice?: string
        }
        Update: {
          archived_at?: string | null
          briefing?: string
          call_minutes?: number
          company_id?: string
          compliance?: Json
          created_at?: string
          created_by?: string
          demo_key?: string | null
          difficulty?: string
          id?: string
          max_attempts?: number | null
          pass_mark?: number
          persona_name?: string
          persona_role?: string
          protected?: boolean
          rubric?: Json
          title?: string
          updated_at?: string
          voice?: string
        }
        Relationships: [
          {
            foreignKeyName: "personas_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_sessions: {
        Row: {
          call_cap_seconds: number | null
          company_id: string
          employee_id: string
          ended_at: string | null
          id: string
          mode: string
          persona_id: string
          relay_ended_leg: number | null
          relay_ended_seconds: number | null
          relay_leg_at: string | null
          relay_legs: number
          relay_prev_leg_at: string | null
          relay_started_at: string | null
          replies: number
          scoring_started_at: string | null
          started_at: string
          status: string
          turn_started_at: string | null
          voice_seconds: number | null
        }
        Insert: {
          call_cap_seconds?: number | null
          company_id: string
          employee_id: string
          ended_at?: string | null
          id?: string
          mode?: string
          persona_id: string
          relay_ended_leg?: number | null
          relay_ended_seconds?: number | null
          relay_leg_at?: string | null
          relay_legs?: number
          relay_prev_leg_at?: string | null
          relay_started_at?: string | null
          replies?: number
          scoring_started_at?: string | null
          started_at?: string
          status?: string
          turn_started_at?: string | null
          voice_seconds?: number | null
        }
        Update: {
          call_cap_seconds?: number | null
          company_id?: string
          employee_id?: string
          ended_at?: string | null
          id?: string
          mode?: string
          persona_id?: string
          relay_ended_leg?: number | null
          relay_ended_seconds?: number | null
          relay_leg_at?: string | null
          relay_legs?: number
          relay_prev_leg_at?: string | null
          relay_started_at?: string | null
          replies?: number
          scoring_started_at?: string | null
          started_at?: string
          status?: string
          turn_started_at?: string | null
          voice_seconds?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "practice_sessions_company_id_employee_id_fkey"
            columns: ["company_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["company_id", "user_id"]
          },
          {
            foreignKeyName: "practice_sessions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_sessions_persona_id_company_id_fkey"
            columns: ["persona_id", "company_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "company_id"]
          },
        ]
      }
      pricing_plans: {
        Row: {
          active: boolean
          cta_href: string
          cta_label: string
          currency: string
          features: Json
          highlighted: boolean
          id: string
          limits: Json
          name: string
          price_cents: number | null
          price_unit: string
          sort_order: number
          tagline: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          cta_href: string
          cta_label: string
          currency?: string
          features?: Json
          highlighted?: boolean
          id: string
          limits?: Json
          name: string
          price_cents?: number | null
          price_unit?: string
          sort_order?: number
          tagline?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          cta_href?: string
          cta_label?: string
          currency?: string
          features?: Json
          highlighted?: boolean
          id?: string
          limits?: Json
          name?: string
          price_cents?: number | null
          price_unit?: string
          sort_order?: number
          tagline?: string
          updated_at?: string
        }
        Relationships: []
      }
      scorecards: {
        Row: {
          company_id: string
          compliance: Json | null
          created_at: string
          criteria: Json
          employee_id: string
          model: string
          overall_pct: number
          persona_id: string
          session_id: string
          summary: string
          tips: Json
        }
        Insert: {
          company_id: string
          compliance?: Json | null
          created_at?: string
          criteria: Json
          employee_id: string
          model: string
          overall_pct: number
          persona_id: string
          session_id: string
          summary: string
          tips?: Json
        }
        Update: {
          company_id?: string
          compliance?: Json | null
          created_at?: string
          criteria?: Json
          employee_id?: string
          model?: string
          overall_pct?: number
          persona_id?: string
          session_id?: string
          summary?: string
          tips?: Json
        }
        Relationships: [
          {
            foreignKeyName: "scorecards_session_id_company_id_fkey"
            columns: ["session_id", "company_id"]
            isOneToOne: false
            referencedRelation: "practice_sessions"
            referencedColumns: ["id", "company_id"]
          },
        ]
      }
      upgrade_requests: {
        Row: {
          company_id: string
          created_at: string
          handled_at: string | null
          id: string
          plan_id: string
          requested_by: string
        }
        Insert: {
          company_id: string
          created_at?: string
          handled_at?: string | null
          id?: string
          plan_id: string
          requested_by: string
        }
        Update: {
          company_id?: string
          created_at?: string
          handled_at?: string | null
          id?: string
          plan_id?: string
          requested_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "upgrade_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "upgrade_requests_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "pricing_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_tickets: {
        Row: {
          continuation: boolean
          expires_at: string
          session_id: string
          ticket_hash: string
          used_at: string | null
        }
        Insert: {
          continuation?: boolean
          expires_at: string
          session_id: string
          ticket_hash: string
          used_at?: string | null
        }
        Update: {
          continuation?: boolean
          expires_at?: string
          session_id?: string
          ticket_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "voice_tickets_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "practice_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invite: { Args: { invite_token: string }; Returns: string }
      company_usage: { Args: never; Returns: Json }
      create_company: { Args: { company_name: string }; Returns: string }
      delete_my_account_data: {
        Args: { p_company_too: boolean }
        Returns: string
      }
      end_voice_leg: {
        Args: {
          p_leg: number
          p_seconds: number
          p_session: string
          p_unused: boolean
        }
        Returns: string
      }
      invite_info: {
        Args: { invite_token: string }
        Returns: {
          company_name: string
          is_valid: boolean
        }[]
      }
      my_plan: {
        Args: never
        Returns: {
          max_people: number
          max_personas: number
          people: number
          personas: number
          plan_id: string
          plan_name: string
          voice_minutes: number
        }[]
      }
      my_usage: { Args: never; Returns: Json }
      plan_overview: {
        Args: never
        Returns: {
          company_id: string
          company_name: string
          created_at: string
          is_demo: boolean
          max_people: number
          max_personas: number
          people: number
          people_out_of_minutes: number
          personas: number
          plan_id: string
          requested_at: string
          requested_plan: string
          voice_minutes_per_person: number
          voice_seconds_this_month: number
        }[]
      }
      refresh_demo_team: { Args: never; Returns: Json }
      register_demo_people: {
        Args: { p_admin: string; p_employee: string }
        Returns: Json
      }
      repair_demo: { Args: never; Returns: Json }
      request_upgrade: { Args: { p_plan: string }; Returns: string }
      save_persona:
        | {
            Args: {
              p_briefing: string
              p_difficulty: string
              p_id: string
              p_instructions: string
              p_persona_name: string
              p_persona_role: string
              p_rubric: Json
              p_title: string
            }
            Returns: string
          }
        | {
            Args: {
              p_briefing: string
              p_difficulty: string
              p_id: string
              p_instructions: string
              p_persona_name: string
              p_persona_role: string
              p_rubric: Json
              p_title: string
              p_voice: string
            }
            Returns: string
          }
        | {
            Args: {
              p_briefing: string
              p_call_minutes: number
              p_difficulty: string
              p_id: string
              p_instructions: string
              p_persona_name: string
              p_persona_role: string
              p_rubric: Json
              p_title: string
              p_voice: string
            }
            Returns: string
          }
        | {
            Args: {
              p_briefing: string
              p_call_minutes: number
              p_compliance: Json
              p_difficulty: string
              p_id: string
              p_instructions: string
              p_persona_name: string
              p_persona_role: string
              p_rubric: Json
              p_title: string
              p_voice: string
            }
            Returns: string
          }
        | {
            Args: {
              p_briefing: string
              p_call_minutes: number
              p_compliance: Json
              p_difficulty: string
              p_id: string
              p_instructions: string
              p_pass_mark: number
              p_persona_name: string
              p_persona_role: string
              p_rubric: Json
              p_title: string
              p_voice: string
            }
            Returns: string
          }
        | {
            Args: {
              p_briefing: string
              p_call_minutes: number
              p_compliance: Json
              p_difficulty: string
              p_id: string
              p_instructions: string
              p_max_attempts: number
              p_pass_mark: number
              p_persona_name: string
              p_persona_role: string
              p_rubric: Json
              p_title: string
              p_voice: string
            }
            Returns: string
          }
      set_company_plan_from_billing: {
        Args: { p_company: string; p_plan: string }
        Returns: string
      }
      set_member_role: {
        Args: { p_role: string; p_user: string }
        Returns: undefined
      }
      start_voice_call: {
        Args: { p_limit: number; p_min_seconds: number; p_session: string }
        Returns: number
      }
      use_ai_quota: { Args: { p_kind: string }; Returns: boolean }
      use_ai_quota_for: {
        Args: { p_kind: string; p_user: string }
        Returns: boolean
      }
      voice_limit_reason: { Args: { p_user: string }; Returns: string }
      voice_seconds_left: { Args: { p_user: string }; Returns: number }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalAmplify">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
