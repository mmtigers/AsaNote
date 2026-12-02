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
      children: {
        Row: {
          avatar_path: string | null
          birth_date: string | null
          created_at: string
          created_by: string
          id: string
          name: string
          nickname: string | null
        }
        Insert: {
          avatar_path?: string | null
          birth_date?: string | null
          created_at?: string
          created_by: string
          id?: string
          name: string
          nickname?: string | null
        }
        Update: {
          avatar_path?: string | null
          birth_date?: string | null
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          nickname?: string | null
        }
        Relationships: []
      }
      evening_concerns: {
        Row: {
          child_id: string | null
          created_at: string
          id: string
          resolved_at: string | null
          title: string
          user_id: string
        }
        Insert: {
          child_id?: string | null
          created_at?: string
          id?: string
          resolved_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          child_id?: string | null
          created_at?: string
          id?: string
          resolved_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "evening_concerns_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      evening_notification_settings: {
        Row: {
          enabled: boolean
          notify_liaison_memo: boolean
          notify_partner_comment: boolean
          notify_partner_record: boolean
          reminder_time: string
          updated_at: string
          user_id: string
        }
        Insert: {
          enabled?: boolean
          notify_liaison_memo?: boolean
          notify_partner_comment?: boolean
          notify_partner_record?: boolean
          reminder_time?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          enabled?: boolean
          notify_liaison_memo?: boolean
          notify_partner_comment?: boolean
          notify_partner_record?: boolean
          reminder_time?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      evening_photos: {
        Row: {
          created_at: string
          id: string
          record_id: string
          storage_path: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          record_id: string
          storage_path: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          record_id?: string
          storage_path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "evening_photos_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "evening_records"
            referencedColumns: ["id"]
          },
        ]
      }
      evening_push_subscriptions: {
        Row: {
          auth_key: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        Insert: {
          auth_key: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth_key?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      evening_record_comments: {
        Row: {
          body: string
          created_at: string
          record_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          record_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          record_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "evening_record_comments_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "evening_records"
            referencedColumns: ["id"]
          },
        ]
      }
      evening_record_reads: {
        Row: {
          read_at: string
          record_id: string
          user_id: string
        }
        Insert: {
          read_at?: string
          record_id: string
          user_id: string
        }
        Update: {
          read_at?: string
          record_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "evening_record_reads_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "evening_records"
            referencedColumns: ["id"]
          },
        ]
      }
      evening_records: {
        Row: {
          behavior_tags: string[]
          body_tags: string[]
          child_id: string | null
          created_at: string
          dinner: string | null
          dinner_why: string[]
          free_tags: string[]
          friend_tags: string[]
          id: string
          memo: string | null
          outcome: string | null
          record_date: string
          response_effect: string | null
          response_tags: string[]
          t_arrive: string | null
          t_bath: string | null
          t_bed: string | null
          t_dinner: string | null
          t_hw_end: string | null
          t_hw_start: string | null
          t_prep: string | null
          trigger_tags: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          behavior_tags?: string[]
          body_tags?: string[]
          child_id?: string | null
          created_at?: string
          dinner?: string | null
          dinner_why?: string[]
          free_tags?: string[]
          friend_tags?: string[]
          id?: string
          memo?: string | null
          outcome?: string | null
          record_date: string
          response_effect?: string | null
          response_tags?: string[]
          t_arrive?: string | null
          t_bath?: string | null
          t_bed?: string | null
          t_dinner?: string | null
          t_hw_end?: string | null
          t_hw_start?: string | null
          t_prep?: string | null
          trigger_tags?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          behavior_tags?: string[]
          body_tags?: string[]
          child_id?: string | null
          created_at?: string
          dinner?: string | null
          dinner_why?: string[]
          free_tags?: string[]
          friend_tags?: string[]
          id?: string
          memo?: string | null
          outcome?: string | null
          record_date?: string
          response_effect?: string | null
          response_tags?: string[]
          t_arrive?: string | null
          t_bath?: string | null
          t_bed?: string | null
          t_dinner?: string | null
          t_hw_end?: string | null
          t_hw_start?: string | null
          t_prep?: string | null
          trigger_tags?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "evening_records_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      evening_rules: {
        Row: {
          child_id: string | null
          created_at: string
          ended_on: string | null
          id: string
          started_on: string
          title: string
          user_id: string
        }
        Insert: {
          child_id?: string | null
          created_at?: string
          ended_on?: string | null
          id?: string
          started_on: string
          title: string
          user_id: string
        }
        Update: {
          child_id?: string | null
          created_at?: string
          ended_on?: string | null
          id?: string
          started_on?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "evening_rules_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          group_id: string
          joined_at: string
          user_id: string
        }
        Insert: {
          group_id: string
          joined_at?: string
          user_id: string
        }
        Update: {
          group_id?: string
          joined_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string | null
        }
        Relationships: []
      }
      liaison_memo_settings: {
        Row: {
          child_id: string
          consented_at: string | null
          consented_by: string | null
          enabled: boolean
          hour: number
          include_memo: boolean
          masked_names: string[]
          recipient_label: string
          style_examples: string[]
          target_chars: number
          updated_at: string
          updated_by: string | null
          weekday: number
        }
        Insert: {
          child_id: string
          consented_at?: string | null
          consented_by?: string | null
          enabled?: boolean
          hour?: number
          include_memo?: boolean
          masked_names?: string[]
          recipient_label?: string
          style_examples?: string[]
          target_chars?: number
          updated_at?: string
          updated_by?: string | null
          weekday?: number
        }
        Update: {
          child_id?: string
          consented_at?: string | null
          consented_by?: string | null
          enabled?: boolean
          hour?: number
          include_memo?: boolean
          masked_names?: string[]
          recipient_label?: string
          style_examples?: string[]
          target_chars?: number
          updated_at?: string
          updated_by?: string | null
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "liaison_memo_settings_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: true
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      liaison_memos: {
        Row: {
          asa_from: string | null
          asa_to: string | null
          attempts: number
          child_id: string
          contact_draft_text: string | null
          contact_edited_text: string | null
          created_at: string
          draft_text: string | null
          due_date: string
          edited_text: string | null
          error: string | null
          final_text: string | null
          id: string
          locked_at: string | null
          model: string | null
          regenerate_count: number
          sent_at: string | null
          sent_by: string | null
          status: string
          updated_at: string
          yoru_from: string | null
          yoru_to: string | null
        }
        Insert: {
          asa_from?: string | null
          asa_to?: string | null
          attempts?: number
          child_id: string
          contact_draft_text?: string | null
          contact_edited_text?: string | null
          created_at?: string
          draft_text?: string | null
          due_date: string
          edited_text?: string | null
          error?: string | null
          final_text?: string | null
          id?: string
          locked_at?: string | null
          model?: string | null
          regenerate_count?: number
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          updated_at?: string
          yoru_from?: string | null
          yoru_to?: string | null
        }
        Update: {
          asa_from?: string | null
          asa_to?: string | null
          attempts?: number
          child_id?: string
          contact_draft_text?: string | null
          contact_edited_text?: string | null
          created_at?: string
          draft_text?: string | null
          due_date?: string
          edited_text?: string | null
          error?: string | null
          final_text?: string | null
          id?: string
          locked_at?: string | null
          model?: string | null
          regenerate_count?: number
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          updated_at?: string
          yoru_from?: string | null
          yoru_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "liaison_memos_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      dearmor: { Args: { "": string }; Returns: string }
      gen_random_uuid: { Args: never; Returns: string }
      gen_salt: { Args: { "": string }; Returns: string }
      pgp_armor_headers: {
        Args: { "": string }
        Returns: Record<string, unknown>[]
      }
      uuid_generate_v1: { Args: never; Returns: string }
      uuid_generate_v1mc: { Args: never; Returns: string }
      uuid_generate_v3: {
        Args: { name: string; namespace: string }
        Returns: string
      }
      uuid_generate_v4: { Args: never; Returns: string }
      uuid_generate_v5: {
        Args: { name: string; namespace: string }
        Returns: string
      }
      uuid_nil: { Args: never; Returns: string }
      uuid_ns_dns: { Args: never; Returns: string }
      uuid_ns_oid: { Args: never; Returns: string }
      uuid_ns_url: { Args: never; Returns: string }
      uuid_ns_x500: { Args: never; Returns: string }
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

