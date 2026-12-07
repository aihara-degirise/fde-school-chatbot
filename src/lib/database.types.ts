/**
 * Supabase のテーブルの型（supabase/migrations と合わせる）。
 * テーブルを変えたら `pnpm supabase gen types --lang=typescript --remote > src/lib/database.types.ts`
 * で作り直すか、同じ形で手で直す。
 */
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      conversations: {
        Row: {
          id: string;
          user_id: string | null;
          title: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          user_id?: string | null;
          title: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          title?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          id: string;
          conversation_id: string;
          role: "user" | "assistant";
          parts: Json;
          created_at: string;
        };
        Insert: {
          id: string;
          conversation_id: string;
          role: "user" | "assistant";
          parts: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          conversation_id?: string;
          role?: "user" | "assistant";
          parts?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      knowledge_chunks: {
        Row: {
          id: string;
          doc_id: string;
          doc_title: string;
          anchor: string;
          heading: string;
          content: string;
          effective_date: string | null;
          embedding: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          doc_id: string;
          doc_title: string;
          anchor: string;
          heading: string;
          content: string;
          effective_date?: string | null;
          embedding: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          doc_id?: string;
          doc_title?: string;
          anchor?: string;
          heading?: string;
          content?: string;
          effective_date?: string | null;
          embedding?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      match_knowledge_chunks: {
        Args: {
          query_embedding: string;
          match_count: number;
        };
        Returns: {
          id: string;
          doc_id: string;
          doc_title: string;
          anchor: string;
          heading: string;
          content: string;
          effective_date: string | null;
          similarity: number;
        }[];
      };
      replace_knowledge_chunks: {
        Args: {
          p_chunks: Json;
        };
        Returns: number;
      };
      save_message: {
        Args: {
          p_conversation_id: string;
          p_user_id: string;
          p_title: string;
          p_id: string;
          p_role: string;
          p_parts: Json;
        };
        Returns: undefined;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
