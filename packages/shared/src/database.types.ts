export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17";
  };
  public: {
    Tables: {
      ai_generation_daily_total: {
        Row: {
          day: string;
          total_count: number;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          total_count?: number;
        };
        Update: {
          day?: string;
          total_count?: number;
        };
        Relationships: [];
      };
      ai_generation_ip_quota: {
        Row: {
          count: number;
          day: string;
          ip_hash: string;
        };
        ComputedFields: never;
        Insert: {
          count?: number;
          day: string;
          ip_hash: string;
        };
        Update: {
          count?: number;
          day?: string;
          ip_hash?: string;
        };
        Relationships: [];
      };
      ai_generation_quota: {
        Row: {
          count: number;
          day: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          count?: number;
          day?: string;
          user_id: string;
        };
        Update: {
          count?: number;
          day?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      bar_ingredient_stock: {
        Row: {
          bar_id: string;
          ingredient_id: string;
          is_86d: boolean;
          updated_at: string;
          updated_by: string;
        };
        ComputedFields: never;
        Insert: {
          bar_id: string;
          ingredient_id: string;
          is_86d?: boolean;
          updated_at?: string;
          updated_by: string;
        };
        Update: {
          bar_id?: string;
          ingredient_id?: string;
          is_86d?: boolean;
          updated_at?: string;
          updated_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bar_ingredient_stock_bar_id_fkey";
            columns: ["bar_id"];
            isOneToOne: false;
            referencedRelation: "bars";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bar_ingredient_stock_ingredient_id_fkey";
            columns: ["ingredient_id"];
            isOneToOne: false;
            referencedRelation: "ingredients";
            referencedColumns: ["id"];
          },
        ];
      };
      bar_invites: {
        Row: {
          accepted_by: string | null;
          bar_id: string;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_by?: string | null;
          bar_id: string;
          created_at?: string;
          email: string;
          expires_at?: string;
          id?: string;
          invited_by: string;
          status?: string;
        };
        Update: {
          accepted_by?: string | null;
          bar_id?: string;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          invited_by?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bar_invites_bar_id_fkey";
            columns: ["bar_id"];
            isOneToOne: false;
            referencedRelation: "bars";
            referencedColumns: ["id"];
          },
        ];
      };
      bar_members: {
        Row: {
          bar_id: string;
          joined_at: string;
          role: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          bar_id: string;
          joined_at?: string;
          role: string;
          user_id: string;
        };
        Update: {
          bar_id?: string;
          joined_at?: string;
          role?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bar_members_bar_id_fkey";
            columns: ["bar_id"];
            isOneToOne: false;
            referencedRelation: "bars";
            referencedColumns: ["id"];
          },
        ];
      };
      bar_menu_items: {
        Row: {
          active: boolean;
          bar_id: string;
          bar_recipe_id: string;
          id: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          bar_id: string;
          bar_recipe_id: string;
          id?: string;
          sort_order?: number;
        };
        Update: {
          active?: boolean;
          bar_id?: string;
          bar_recipe_id?: string;
          id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "bar_menu_items_bar_id_fkey";
            columns: ["bar_id"];
            isOneToOne: false;
            referencedRelation: "bars";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bar_menu_items_bar_recipe_id_fkey";
            columns: ["bar_recipe_id"];
            isOneToOne: false;
            referencedRelation: "bar_recipes";
            referencedColumns: ["id"];
          },
        ];
      };
      bar_recipe_ingredients: {
        Row: {
          amount_unit: string | null;
          amount_value: number | null;
          bar_recipe_id: string;
          ingredient_id: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          amount_unit?: string | null;
          amount_value?: number | null;
          bar_recipe_id: string;
          ingredient_id: string;
          sort_order?: number;
        };
        Update: {
          amount_unit?: string | null;
          amount_value?: number | null;
          bar_recipe_id?: string;
          ingredient_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "bar_recipe_ingredients_bar_recipe_id_fkey";
            columns: ["bar_recipe_id"];
            isOneToOne: false;
            referencedRelation: "bar_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bar_recipe_ingredients_ingredient_id_fkey";
            columns: ["ingredient_id"];
            isOneToOne: false;
            referencedRelation: "ingredients";
            referencedColumns: ["id"];
          },
        ];
      };
      bar_recipes: {
        Row: {
          bar_id: string;
          base_recipe_id: string | null;
          created_at: string;
          created_by: string;
          deleted_at: string | null;
          garnish: string | null;
          glass: string | null;
          ice: string | null;
          id: string;
          instructions: string | null;
          method: string | null;
          name: string;
          straining: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bar_id: string;
          base_recipe_id?: string | null;
          created_at?: string;
          created_by: string;
          deleted_at?: string | null;
          garnish?: string | null;
          glass?: string | null;
          ice?: string | null;
          id?: string;
          instructions?: string | null;
          method?: string | null;
          name: string;
          straining?: string | null;
          updated_at?: string;
        };
        Update: {
          bar_id?: string;
          base_recipe_id?: string | null;
          created_at?: string;
          created_by?: string;
          deleted_at?: string | null;
          garnish?: string | null;
          glass?: string | null;
          ice?: string | null;
          id?: string;
          instructions?: string | null;
          method?: string | null;
          name?: string;
          straining?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bar_recipes_bar_id_fkey";
            columns: ["bar_id"];
            isOneToOne: false;
            referencedRelation: "bars";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bar_recipes_base_recipe_id_fkey";
            columns: ["base_recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bar_recipes_base_recipe_id_fkey";
            columns: ["base_recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bar_recipes_base_recipe_id_fkey";
            columns: ["base_recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bar_recipes_base_recipe_id_fkey";
            columns: ["base_recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      bars: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          id?: string;
          name: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      collection_recipes: {
        Row: {
          added_at: string;
          collection_id: string;
          position: number;
          recipe_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          collection_id: string;
          position?: number;
          recipe_id: string;
        };
        Update: {
          added_at?: string;
          collection_id?: string;
          position?: number;
          recipe_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "collection_recipes_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: false;
            referencedRelation: "collections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collection_recipes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collection_recipes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collection_recipes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collection_recipes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      collections: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          share_token: string | null;
          shared_at: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          share_token?: string | null;
          shared_at?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          share_token?: string | null;
          shared_at?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      comment_photos: {
        Row: {
          alt_text: string | null;
          comment_id: string;
          created_at: string;
          flag_categories: string[] | null;
          flag_reason: Database["public"]["Enums"]["moderation_flag_reason"] | null;
          flagged_at: string | null;
          height: number;
          id: string;
          moderation_status: Database["public"]["Enums"]["moderation_status"];
          position: number;
          screened_at: string | null;
          screening_attempts: number;
          screening_claimed_at: string | null;
          storage_path: string;
          user_id: string;
          width: number;
        };
        ComputedFields: never;
        Insert: {
          alt_text?: string | null;
          comment_id: string;
          created_at?: string;
          flag_categories?: string[] | null;
          flag_reason?: Database["public"]["Enums"]["moderation_flag_reason"] | null;
          flagged_at?: string | null;
          height: number;
          id?: string;
          moderation_status?: Database["public"]["Enums"]["moderation_status"];
          position: number;
          screened_at?: string | null;
          screening_attempts?: number;
          screening_claimed_at?: string | null;
          storage_path: string;
          user_id: string;
          width: number;
        };
        Update: {
          alt_text?: string | null;
          comment_id?: string;
          created_at?: string;
          flag_categories?: string[] | null;
          flag_reason?: Database["public"]["Enums"]["moderation_flag_reason"] | null;
          flagged_at?: string | null;
          height?: number;
          id?: string;
          moderation_status?: Database["public"]["Enums"]["moderation_status"];
          position?: number;
          screened_at?: string | null;
          screening_attempts?: number;
          screening_claimed_at?: string | null;
          storage_path?: string;
          user_id?: string;
          width?: number;
        };
        Relationships: [
          {
            foreignKeyName: "comment_photos_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "comments";
            referencedColumns: ["id"];
          },
        ];
      };
      comments: {
        Row: {
          body: string | null;
          created_at: string;
          flag_reason: Database["public"]["Enums"]["moderation_flag_reason"] | null;
          flagged_at: string | null;
          id: string;
          moderation_status: Database["public"]["Enums"]["moderation_status"];
          recipe_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          created_at?: string;
          flag_reason?: Database["public"]["Enums"]["moderation_flag_reason"] | null;
          flagged_at?: string | null;
          id?: string;
          moderation_status?: Database["public"]["Enums"]["moderation_status"];
          recipe_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          flag_reason?: Database["public"]["Enums"]["moderation_flag_reason"] | null;
          flagged_at?: string | null;
          id?: string;
          moderation_status?: Database["public"]["Enums"]["moderation_status"];
          recipe_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "comments_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      content_reports: {
        Row: {
          comment_id: string | null;
          content_author_id: string | null;
          counts_toward_hide: boolean;
          created_at: string;
          id: string;
          note: string | null;
          photo_id: string | null;
          reason: Database["public"]["Enums"]["report_reason"];
          reporter_id: string;
          resolution: Database["public"]["Enums"]["report_resolution"] | null;
          resolved_at: string | null;
          resolved_by: string | null;
          target_kind: Database["public"]["Enums"]["report_target_kind"];
        };
        ComputedFields: never;
        Insert: {
          comment_id?: string | null;
          content_author_id?: string | null;
          counts_toward_hide: boolean;
          created_at?: string;
          id?: string;
          note?: string | null;
          photo_id?: string | null;
          reason: Database["public"]["Enums"]["report_reason"];
          reporter_id: string;
          resolution?: Database["public"]["Enums"]["report_resolution"] | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          target_kind: Database["public"]["Enums"]["report_target_kind"];
        };
        Update: {
          comment_id?: string | null;
          content_author_id?: string | null;
          counts_toward_hide?: boolean;
          created_at?: string;
          id?: string;
          note?: string | null;
          photo_id?: string | null;
          reason?: Database["public"]["Enums"]["report_reason"];
          reporter_id?: string;
          resolution?: Database["public"]["Enums"]["report_resolution"] | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          target_kind?: Database["public"]["Enums"]["report_target_kind"];
        };
        Relationships: [
          {
            foreignKeyName: "content_reports_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "content_reports_photo_id_fkey";
            columns: ["photo_id"];
            isOneToOne: false;
            referencedRelation: "comment_photos";
            referencedColumns: ["id"];
          },
        ];
      };
      creator_pages: {
        Row: {
          created_at: string;
          hidden: boolean;
          public_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          hidden?: boolean;
          public_id?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          hidden?: boolean;
          public_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      display_name_screening_daily_total: {
        Row: {
          count: number;
          day: string;
        };
        ComputedFields: never;
        Insert: {
          count?: number;
          day: string;
        };
        Update: {
          count?: number;
          day?: string;
        };
        Relationships: [];
      };
      favorites: {
        Row: {
          created_at: string;
          recipe_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          recipe_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          recipe_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "favorites_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "favorites_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "favorites_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "favorites_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      glossary_term_forms: {
        Row: {
          form: string;
          id: number;
          locale: string;
          term_id: string;
        };
        ComputedFields: never;
        Insert: {
          form: string;
          id?: never;
          locale: string;
          term_id: string;
        };
        Update: {
          form?: string;
          id?: never;
          locale?: string;
          term_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "glossary_term_forms_translation_fkey";
            columns: ["term_id", "locale"];
            isOneToOne: false;
            referencedRelation: "glossary_term_translations";
            referencedColumns: ["term_id", "locale"];
          },
        ];
      };
      glossary_term_translations: {
        Row: {
          content_hash: string;
          definition: string;
          locale: string;
          name: string;
          source_en_hash: string | null;
          term_id: string;
        };
        ComputedFields: never;
        Insert: {
          content_hash?: never;
          definition: string;
          locale: string;
          name: string;
          source_en_hash?: string | null;
          term_id: string;
        };
        Update: {
          content_hash?: never;
          definition?: string;
          locale?: string;
          name?: string;
          source_en_hash?: string | null;
          term_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "glossary_term_translations_locale_fkey";
            columns: ["locale"];
            isOneToOne: false;
            referencedRelation: "supported_locales";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "glossary_term_translations_term_id_fkey";
            columns: ["term_id"];
            isOneToOne: false;
            referencedRelation: "glossary_terms";
            referencedColumns: ["id"];
          },
        ];
      };
      glossary_terms: {
        Row: {
          created_at: string;
          id: string;
          learn_article_id: string | null;
          link_in_text: boolean;
          slug: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          learn_article_id?: string | null;
          link_in_text?: boolean;
          slug: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          learn_article_id?: string | null;
          link_in_text?: boolean;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "glossary_terms_learn_article_id_fkey";
            columns: ["learn_article_id"];
            isOneToOne: false;
            referencedRelation: "learn_articles";
            referencedColumns: ["id"];
          },
        ];
      };
      homemade_batches: {
        Row: {
          created_at: string;
          ingredient_id: string;
          made_on: string;
          updated_at: string;
          user_id: string;
          variant: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ingredient_id: string;
          made_on: string;
          updated_at?: string;
          user_id: string;
          variant?: string;
        };
        Update: {
          created_at?: string;
          ingredient_id?: string;
          made_on?: string;
          updated_at?: string;
          user_id?: string;
          variant?: string;
        };
        Relationships: [
          {
            foreignKeyName: "homemade_batches_pantry_item_fkey";
            columns: ["user_id", "ingredient_id"];
            isOneToOne: true;
            referencedRelation: "pantry_items";
            referencedColumns: ["user_id", "ingredient_id"];
          },
        ];
      };
      ingredient_substitute_translations: {
        Row: {
          created_at: string;
          ingredient_id: string;
          locale: string;
          note: string;
          source_note_hash: string;
          substitute_ingredient_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ingredient_id: string;
          locale: string;
          note: string;
          source_note_hash: string;
          substitute_ingredient_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          ingredient_id?: string;
          locale?: string;
          note?: string;
          source_note_hash?: string;
          substitute_ingredient_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ingredient_substitute_transla_ingredient_id_substitute_ing_fkey";
            columns: ["ingredient_id", "substitute_ingredient_id"];
            isOneToOne: false;
            referencedRelation: "ingredient_substitutes";
            referencedColumns: ["ingredient_id", "substitute_ingredient_id"];
          },
          {
            foreignKeyName: "ingredient_substitute_translations_locale_fkey";
            columns: ["locale"];
            isOneToOne: false;
            referencedRelation: "supported_locales";
            referencedColumns: ["code"];
          },
        ];
      };
      ingredient_substitutes: {
        Row: {
          created_at: string;
          ingredient_id: string;
          note: string | null;
          note_hash: string | null;
          rank: number;
          ratio: number;
          substitute_ingredient_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ingredient_id: string;
          note?: string | null;
          note_hash?: never;
          rank: number;
          ratio?: number;
          substitute_ingredient_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          ingredient_id?: string;
          note?: string | null;
          note_hash?: never;
          rank?: number;
          ratio?: number;
          substitute_ingredient_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ingredient_substitutes_ingredient_id_fkey";
            columns: ["ingredient_id"];
            isOneToOne: false;
            referencedRelation: "ingredients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ingredient_substitutes_substitute_ingredient_id_fkey";
            columns: ["substitute_ingredient_id"];
            isOneToOne: false;
            referencedRelation: "ingredients";
            referencedColumns: ["id"];
          },
        ];
      };
      ingredient_translations: {
        Row: {
          created_at: string;
          ingredient_id: string;
          locale: string;
          name: string;
          source_name_hash: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ingredient_id: string;
          locale: string;
          name: string;
          source_name_hash: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          ingredient_id?: string;
          locale?: string;
          name?: string;
          source_name_hash?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ingredient_translations_ingredient_id_fkey";
            columns: ["ingredient_id"];
            isOneToOne: false;
            referencedRelation: "ingredients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ingredient_translations_locale_fkey";
            columns: ["locale"];
            isOneToOne: false;
            referencedRelation: "supported_locales";
            referencedColumns: ["code"];
          },
        ];
      };
      ingredients: {
        Row: {
          abv: number | null;
          allergens: string[] | null;
          category: string | null;
          category_source_name_hash: string | null;
          created_at: string;
          id: string;
          image_url: string | null;
          is_staple: boolean;
          name: string;
          normalized_name: string | null;
          price_tier: string | null;
          strength_reviewed_at: string | null;
          substitutes_reviewed_at: string | null;
          substitutes_source: string | null;
          syrup_kind: string | null;
          updated_at: string;
          volume_role: string | null;
        };
        ComputedFields: never;
        Insert: {
          abv?: number | null;
          allergens?: string[] | null;
          category?: string | null;
          category_source_name_hash?: string | null;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          is_staple?: boolean;
          name: string;
          normalized_name?: never;
          price_tier?: string | null;
          strength_reviewed_at?: string | null;
          substitutes_reviewed_at?: string | null;
          substitutes_source?: string | null;
          syrup_kind?: string | null;
          updated_at?: string;
          volume_role?: string | null;
        };
        Update: {
          abv?: number | null;
          allergens?: string[] | null;
          category?: string | null;
          category_source_name_hash?: string | null;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          is_staple?: boolean;
          name?: string;
          normalized_name?: never;
          price_tier?: string | null;
          strength_reviewed_at?: string | null;
          substitutes_reviewed_at?: string | null;
          substitutes_source?: string | null;
          syrup_kind?: string | null;
          updated_at?: string;
          volume_role?: string | null;
        };
        Relationships: [];
      };
      learn_articles: {
        Row: {
          body_markdown: string;
          category: string;
          created_at: string;
          id: string;
          published_at: string | null;
          source_topic: string | null;
          status: string;
          summary: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body_markdown: string;
          category: string;
          created_at?: string;
          id?: string;
          published_at?: string | null;
          source_topic?: string | null;
          status?: string;
          summary: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          body_markdown?: string;
          category?: string;
          created_at?: string;
          id?: string;
          published_at?: string | null;
          source_topic?: string | null;
          status?: string;
          summary?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      made_it_entries: {
        Row: {
          comment: string | null;
          created_at: string;
          id: string;
          made_on: string;
          recipe_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          comment?: string | null;
          created_at?: string;
          id?: string;
          made_on: string;
          recipe_id: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          comment?: string | null;
          created_at?: string;
          id?: string;
          made_on?: string;
          recipe_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "made_it_entries_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "made_it_entries_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "made_it_entries_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "made_it_entries_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      pairing_food_translations: {
        Row: {
          food_id: string;
          locale: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          food_id: string;
          locale: string;
          name: string;
        };
        Update: {
          food_id?: string;
          locale?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pairing_food_translations_food_id_fkey";
            columns: ["food_id"];
            isOneToOne: false;
            referencedRelation: "pairing_foods";
            referencedColumns: ["id"];
          },
        ];
      };
      pairing_foods: {
        Row: {
          created_at: string;
          food_group: string;
          id: string;
          name: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          food_group: string;
          id: string;
          name: string;
          sort_order: number;
        };
        Update: {
          created_at?: string;
          food_group?: string;
          id?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      pantry_items: {
        Row: {
          created_at: string;
          ingredient_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ingredient_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          ingredient_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pantry_items_ingredient_id_fkey";
            columns: ["ingredient_id"];
            isOneToOne: false;
            referencedRelation: "ingredients";
            referencedColumns: ["id"];
          },
        ];
      };
      party_plan_drinks: {
        Row: {
          as_mocktail: boolean;
          created_at: string;
          custom_dilution_percent: number | null;
          dilution_level: string | null;
          plan_id: string;
          recipe_id: string;
          servings_override: number | null;
        };
        ComputedFields: never;
        Insert: {
          as_mocktail?: boolean;
          created_at?: string;
          custom_dilution_percent?: number | null;
          dilution_level?: string | null;
          plan_id: string;
          recipe_id: string;
          servings_override?: number | null;
        };
        Update: {
          as_mocktail?: boolean;
          created_at?: string;
          custom_dilution_percent?: number | null;
          dilution_level?: string | null;
          plan_id?: string;
          recipe_id?: string;
          servings_override?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "party_plan_drinks_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "party_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "party_plan_drinks_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "party_plan_drinks_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "party_plan_drinks_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "party_plan_drinks_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      party_plans: {
        Row: {
          created_at: string;
          drinks_per_guest: number;
          guest_count: number;
          id: string;
          name: string;
          party_date: string | null;
          share_token: string | null;
          shared_at: string | null;
          unit: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          drinks_per_guest?: number;
          guest_count?: number;
          id?: string;
          name: string;
          party_date?: string | null;
          share_token?: string | null;
          shared_at?: string | null;
          unit?: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          drinks_per_guest?: number;
          guest_count?: number;
          id?: string;
          name?: string;
          party_date?: string | null;
          share_token?: string | null;
          shared_at?: string | null;
          unit?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      photo_screening_usage: {
        Row: {
          calls: number;
          day: string;
        };
        ComputedFields: never;
        Insert: {
          calls?: number;
          day: string;
        };
        Update: {
          calls?: number;
          day?: string;
        };
        Relationships: [];
      };
      pinned_recipes: {
        Row: {
          bar_recipe_id: string | null;
          id: string;
          pinned_at: string;
          recipe_id: string | null;
          sort_order: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          bar_recipe_id?: string | null;
          id?: string;
          pinned_at?: string;
          recipe_id?: string | null;
          sort_order?: number;
          user_id: string;
        };
        Update: {
          bar_recipe_id?: string | null;
          id?: string;
          pinned_at?: string;
          recipe_id?: string | null;
          sort_order?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pinned_recipes_bar_recipe_id_fkey";
            columns: ["bar_recipe_id"];
            isOneToOne: false;
            referencedRelation: "bar_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pinned_recipes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pinned_recipes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pinned_recipes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pinned_recipes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      quiz_attempts: {
        Row: {
          completed_at: string;
          id: string;
          quiz_id: string;
          score: number;
          total: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          completed_at?: string;
          id?: string;
          quiz_id: string;
          score: number;
          total: number;
          user_id: string;
        };
        Update: {
          completed_at?: string;
          id?: string;
          quiz_id?: string;
          score?: number;
          total?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quiz_attempts_quiz_id_fkey";
            columns: ["quiz_id"];
            isOneToOne: false;
            referencedRelation: "quizzes";
            referencedColumns: ["id"];
          },
        ];
      };
      quiz_questions: {
        Row: {
          correct_option_index: number;
          explanation: string | null;
          id: string;
          options: NonNullable<Json>;
          prompt: string;
          question_type: string;
          quiz_id: string;
          sort_order: number;
          source_anchor: string | null;
          source_article_id: string | null;
          source_recipe_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          correct_option_index: number;
          explanation?: string | null;
          id?: string;
          options: NonNullable<Json>;
          prompt: string;
          question_type: string;
          quiz_id: string;
          sort_order: number;
          source_anchor?: string | null;
          source_article_id?: string | null;
          source_recipe_id?: string | null;
        };
        Update: {
          correct_option_index?: number;
          explanation?: string | null;
          id?: string;
          options?: NonNullable<Json>;
          prompt?: string;
          question_type?: string;
          quiz_id?: string;
          sort_order?: number;
          source_anchor?: string | null;
          source_article_id?: string | null;
          source_recipe_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "quiz_questions_quiz_id_fkey";
            columns: ["quiz_id"];
            isOneToOne: false;
            referencedRelation: "quizzes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_questions_source_article_id_fkey";
            columns: ["source_article_id"];
            isOneToOne: false;
            referencedRelation: "learn_articles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_questions_source_recipe_id_fkey";
            columns: ["source_recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_questions_source_recipe_id_fkey";
            columns: ["source_recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_questions_source_recipe_id_fkey";
            columns: ["source_recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_questions_source_recipe_id_fkey";
            columns: ["source_recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      quizzes: {
        Row: {
          created_at: string;
          id: string;
          published_at: string | null;
          source_ref: string;
          source_type: string;
          status: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          published_at?: string | null;
          source_ref: string;
          source_type: string;
          status?: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          published_at?: string | null;
          source_ref?: string;
          source_type?: string;
          status?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      ratings: {
        Row: {
          created_at: string;
          recipe_id: string;
          score: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          recipe_id: string;
          score: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          recipe_id?: string;
          score?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ratings_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ratings_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ratings_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ratings_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      recipe_aliases: {
        Row: {
          alias: string;
          created_at: string;
          id: string;
          recipe_id: string;
          source: string;
        };
        ComputedFields: never;
        Insert: {
          alias: string;
          created_at?: string;
          id?: string;
          recipe_id: string;
          source: string;
        };
        Update: {
          alias?: string;
          created_at?: string;
          id?: string;
          recipe_id?: string;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_aliases_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_aliases_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_aliases_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_aliases_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      recipe_food_pairings: {
        Row: {
          food_id: string;
          position: number;
          recipe_id: string;
        };
        ComputedFields: never;
        Insert: {
          food_id: string;
          position: number;
          recipe_id: string;
        };
        Update: {
          food_id?: string;
          position?: number;
          recipe_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_food_pairings_food_id_fkey";
            columns: ["food_id"];
            isOneToOne: false;
            referencedRelation: "pairing_foods";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_food_pairings_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_food_pairings_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_food_pairings_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_food_pairings_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      recipe_ingredient_translations: {
        Row: {
          ingredient_id: string;
          locale: string;
          measure: string | null;
          recipe_id: string;
        };
        ComputedFields: never;
        Insert: {
          ingredient_id: string;
          locale: string;
          measure?: string | null;
          recipe_id: string;
        };
        Update: {
          ingredient_id?: string;
          locale?: string;
          measure?: string | null;
          recipe_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_ingredient_translations_locale_fkey";
            columns: ["locale"];
            isOneToOne: false;
            referencedRelation: "supported_locales";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "recipe_ingredient_translations_recipe_id_ingredient_id_fkey";
            columns: ["recipe_id", "ingredient_id"];
            isOneToOne: false;
            referencedRelation: "recipe_ingredients";
            referencedColumns: ["recipe_id", "ingredient_id"];
          },
        ];
      };
      recipe_ingredients: {
        Row: {
          amount_max_value: number | null;
          amount_unit: string | null;
          amount_value: number | null;
          ingredient_id: string;
          measure: string | null;
          no_measure_reviewed_at: string | null;
          recipe_id: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          amount_max_value?: number | null;
          amount_unit?: string | null;
          amount_value?: number | null;
          ingredient_id: string;
          measure?: string | null;
          no_measure_reviewed_at?: string | null;
          recipe_id: string;
          sort_order: number;
        };
        Update: {
          amount_max_value?: number | null;
          amount_unit?: string | null;
          amount_value?: number | null;
          ingredient_id?: string;
          measure?: string | null;
          no_measure_reviewed_at?: string | null;
          recipe_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_ingredients_ingredient_id_fkey";
            columns: ["ingredient_id"];
            isOneToOne: false;
            referencedRelation: "ingredients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_ingredients_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_ingredients_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_ingredients_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_ingredients_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      recipe_notes: {
        Row: {
          body: string;
          created_at: string;
          recipe_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          recipe_id: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          recipe_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_notes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_notes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_notes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_notes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      recipe_screening_daily_total: {
        Row: {
          count: number;
          day: string;
        };
        ComputedFields: never;
        Insert: {
          count?: number;
          day: string;
        };
        Update: {
          count?: number;
          day?: string;
        };
        Relationships: [];
      };
      recipe_submission_usage: {
        Row: {
          count: number;
          day: string;
          edit_count: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          count: number;
          day: string;
          edit_count?: number;
          user_id: string;
        };
        Update: {
          count?: number;
          day?: string;
          edit_count?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      recipe_submissions: {
        Row: {
          alcoholic_status: string;
          approved_recipe_id: string | null;
          author_id: string;
          based_on_recipe_id: string | null;
          created_at: string;
          edit_count: number;
          edit_day: string | null;
          glass: string | null;
          id: string;
          ingredients: NonNullable<Json>;
          instructions: string;
          locale: string;
          name: string;
          note: string | null;
          photo_path: string | null;
          photo_screening: string | null;
          rejection_reason: string | null;
          reviewed_at: string | null;
          screening_attempts: number;
          screening_claimed_at: string | null;
          screening_note: string | null;
          source_version_id: string | null;
          status: string;
          submitted_at: string;
          text_screening: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          alcoholic_status: string;
          approved_recipe_id?: string | null;
          author_id: string;
          based_on_recipe_id?: string | null;
          created_at?: string;
          edit_count?: number;
          edit_day?: string | null;
          glass?: string | null;
          id?: string;
          ingredients: NonNullable<Json>;
          instructions: string;
          locale: string;
          name: string;
          note?: string | null;
          photo_path?: string | null;
          photo_screening?: string | null;
          rejection_reason?: string | null;
          reviewed_at?: string | null;
          screening_attempts?: number;
          screening_claimed_at?: string | null;
          screening_note?: string | null;
          source_version_id?: string | null;
          status: string;
          submitted_at?: string;
          text_screening?: string;
          updated_at?: string;
        };
        Update: {
          alcoholic_status?: string;
          approved_recipe_id?: string | null;
          author_id?: string;
          based_on_recipe_id?: string | null;
          created_at?: string;
          edit_count?: number;
          edit_day?: string | null;
          glass?: string | null;
          id?: string;
          ingredients?: NonNullable<Json>;
          instructions?: string;
          locale?: string;
          name?: string;
          note?: string | null;
          photo_path?: string | null;
          photo_screening?: string | null;
          rejection_reason?: string | null;
          reviewed_at?: string | null;
          screening_attempts?: number;
          screening_claimed_at?: string | null;
          screening_note?: string | null;
          source_version_id?: string | null;
          status?: string;
          submitted_at?: string;
          text_screening?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_submissions_approved_recipe_id_fkey";
            columns: ["approved_recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_submissions_approved_recipe_id_fkey";
            columns: ["approved_recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_submissions_approved_recipe_id_fkey";
            columns: ["approved_recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_submissions_approved_recipe_id_fkey";
            columns: ["approved_recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_submissions_based_on_recipe_id_fkey";
            columns: ["based_on_recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_submissions_based_on_recipe_id_fkey";
            columns: ["based_on_recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_submissions_based_on_recipe_id_fkey";
            columns: ["based_on_recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_submissions_based_on_recipe_id_fkey";
            columns: ["based_on_recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_submissions_locale_fkey";
            columns: ["locale"];
            isOneToOne: false;
            referencedRelation: "supported_locales";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "recipe_submissions_source_version_id_fkey";
            columns: ["source_version_id"];
            isOneToOne: false;
            referencedRelation: "recipe_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      recipe_tags: {
        Row: {
          recipe_id: string;
          tag_id: string;
        };
        ComputedFields: never;
        Insert: {
          recipe_id: string;
          tag_id: string;
        };
        Update: {
          recipe_id?: string;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_tags_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_tags_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_tags_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_tags_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_tags_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
      recipe_translations: {
        Row: {
          bartender_tip: string | null;
          created_at: string;
          drink_style_note: string | null;
          glass: string | null;
          instructions: string;
          locale: string;
          name: string;
          name_search: unknown;
          presentation_tip: string | null;
          recipe_id: string;
          source_name_hash: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bartender_tip?: string | null;
          created_at?: string;
          drink_style_note?: string | null;
          glass?: string | null;
          instructions: string;
          locale: string;
          name: string;
          name_search?: unknown;
          presentation_tip?: string | null;
          recipe_id: string;
          source_name_hash: string;
          updated_at?: string;
        };
        Update: {
          bartender_tip?: string | null;
          created_at?: string;
          drink_style_note?: string | null;
          glass?: string | null;
          instructions?: string;
          locale?: string;
          name?: string;
          name_search?: unknown;
          presentation_tip?: string | null;
          recipe_id?: string;
          source_name_hash?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_translations_locale_fkey";
            columns: ["locale"];
            isOneToOne: false;
            referencedRelation: "supported_locales";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "recipe_translations_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_translations_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_translations_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_translations_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      recipe_version_ingredients: {
        Row: {
          amount_max_value: number | null;
          amount_unit: string | null;
          amount_value: number | null;
          ingredient_id: string | null;
          measure: string | null;
          name: string;
          sort_order: number;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_max_value?: number | null;
          amount_unit?: string | null;
          amount_value?: number | null;
          ingredient_id?: string | null;
          measure?: string | null;
          name: string;
          sort_order: number;
          version_id: string;
        };
        Update: {
          amount_max_value?: number | null;
          amount_unit?: string | null;
          amount_value?: number | null;
          ingredient_id?: string | null;
          measure?: string | null;
          name?: string;
          sort_order?: number;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_version_ingredients_ingredient_id_fkey";
            columns: ["ingredient_id"];
            isOneToOne: false;
            referencedRelation: "ingredients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_version_ingredients_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "recipe_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      recipe_versions: {
        Row: {
          created_at: string;
          id: string;
          instructions: string;
          name: string;
          origin: string;
          original_fingerprint: string | null;
          original_name: string;
          recipe_id: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          instructions: string;
          name: string;
          origin: string;
          original_fingerprint?: string | null;
          original_name: string;
          recipe_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          instructions?: string;
          name?: string;
          origin?: string;
          original_fingerprint?: string | null;
          original_name?: string;
          recipe_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_versions_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_versions_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_versions_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_versions_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      recipes: {
        Row: {
          admin_locked_at: string | null;
          alcoholic_status: string;
          bartender_tip: string | null;
          based_on_recipe_id: string | null;
          created_at: string;
          deleted_at: string | null;
          difficulty: string | null;
          difficulty_source_name_hash: string | null;
          drink_style: string | null;
          drink_style_note: string | null;
          extra_tools: string[] | null;
          extra_tools_source: string | null;
          fame_score: number | null;
          flavor_profile_locked: boolean;
          glass: string | null;
          iba: string | null;
          id: string;
          image_origin: string | null;
          image_source_url: string | null;
          image_url: string | null;
          instructions: string;
          latest_source_hash: string | null;
          merged_into_recipe_id: string | null;
          method: string | null;
          method_source: string | null;
          method_source_name_hash: string | null;
          name: string;
          name_search: unknown;
          pairings_attempted_at: string | null;
          pairings_reviewed_at: string | null;
          pairings_source: string | null;
          popularity_rank: number | null;
          presentation_tip: string | null;
          region: string | null;
          source: string;
          source_hash: string | null;
          source_id: string;
          straining: string | null;
          submitted_by: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          admin_locked_at?: string | null;
          alcoholic_status?: string;
          bartender_tip?: string | null;
          based_on_recipe_id?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          difficulty?: string | null;
          difficulty_source_name_hash?: string | null;
          drink_style?: string | null;
          drink_style_note?: string | null;
          extra_tools?: string[] | null;
          extra_tools_source?: string | null;
          fame_score?: number | null;
          flavor_profile_locked?: boolean;
          glass?: string | null;
          iba?: string | null;
          id?: string;
          image_origin?: string | null;
          image_source_url?: string | null;
          image_url?: string | null;
          instructions: string;
          latest_source_hash?: string | null;
          merged_into_recipe_id?: string | null;
          method?: string | null;
          method_source?: string | null;
          method_source_name_hash?: string | null;
          name: string;
          name_search?: never;
          pairings_attempted_at?: string | null;
          pairings_reviewed_at?: string | null;
          pairings_source?: string | null;
          popularity_rank?: number | null;
          presentation_tip?: string | null;
          region?: string | null;
          source?: string;
          source_hash?: string | null;
          source_id: string;
          straining?: string | null;
          submitted_by?: string | null;
          updated_at?: string;
        };
        Update: {
          admin_locked_at?: string | null;
          alcoholic_status?: string;
          bartender_tip?: string | null;
          based_on_recipe_id?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          difficulty?: string | null;
          difficulty_source_name_hash?: string | null;
          drink_style?: string | null;
          drink_style_note?: string | null;
          extra_tools?: string[] | null;
          extra_tools_source?: string | null;
          fame_score?: number | null;
          flavor_profile_locked?: boolean;
          glass?: string | null;
          iba?: string | null;
          id?: string;
          image_origin?: string | null;
          image_source_url?: string | null;
          image_url?: string | null;
          instructions?: string;
          latest_source_hash?: string | null;
          merged_into_recipe_id?: string | null;
          method?: string | null;
          method_source?: string | null;
          method_source_name_hash?: string | null;
          name?: string;
          name_search?: never;
          pairings_attempted_at?: string | null;
          pairings_reviewed_at?: string | null;
          pairings_source?: string | null;
          popularity_rank?: number | null;
          presentation_tip?: string | null;
          region?: string | null;
          source?: string;
          source_hash?: string | null;
          source_id?: string;
          straining?: string | null;
          submitted_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipes_based_on_recipe_id_fkey";
            columns: ["based_on_recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipes_based_on_recipe_id_fkey";
            columns: ["based_on_recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipes_based_on_recipe_id_fkey";
            columns: ["based_on_recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipes_based_on_recipe_id_fkey";
            columns: ["based_on_recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipes_merged_into_recipe_id_fkey";
            columns: ["merged_into_recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipes_merged_into_recipe_id_fkey";
            columns: ["merged_into_recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipes_merged_into_recipe_id_fkey";
            columns: ["merged_into_recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipes_merged_into_recipe_id_fkey";
            columns: ["merged_into_recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      seasonal_collection_tags: {
        Row: {
          collection_id: string;
          tag_id: string;
        };
        ComputedFields: never;
        Insert: {
          collection_id: string;
          tag_id: string;
        };
        Update: {
          collection_id?: string;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "seasonal_collection_tags_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: false;
            referencedRelation: "seasonal_collections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "seasonal_collection_tags_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
      seasonal_collection_translations: {
        Row: {
          collection_id: string;
          description: string;
          locale: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          collection_id: string;
          description: string;
          locale: string;
          name: string;
        };
        Update: {
          collection_id?: string;
          description?: string;
          locale?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "seasonal_collection_translations_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: false;
            referencedRelation: "seasonal_collections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "seasonal_collection_translations_locale_fkey";
            columns: ["locale"];
            isOneToOne: false;
            referencedRelation: "supported_locales";
            referencedColumns: ["code"];
          },
        ];
      };
      seasonal_collection_windows: {
        Row: {
          collection_id: string;
          end_day: number | null;
          end_month: number | null;
          ends_on: string | null;
          id: string;
          start_day: number | null;
          start_month: number | null;
          starts_on: string | null;
        };
        ComputedFields: never;
        Insert: {
          collection_id: string;
          end_day?: number | null;
          end_month?: number | null;
          ends_on?: string | null;
          id?: string;
          start_day?: number | null;
          start_month?: number | null;
          starts_on?: string | null;
        };
        Update: {
          collection_id?: string;
          end_day?: number | null;
          end_month?: number | null;
          ends_on?: string | null;
          id?: string;
          start_day?: number | null;
          start_month?: number | null;
          starts_on?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "seasonal_collection_windows_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: false;
            referencedRelation: "seasonal_collections";
            referencedColumns: ["id"];
          },
        ];
      };
      seasonal_collections: {
        Row: {
          created_at: string;
          id: string;
          is_enabled: boolean;
          kind: string;
          priority: number;
          slug: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_enabled?: boolean;
          kind: string;
          priority?: number;
          slug: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_enabled?: boolean;
          kind?: string;
          priority?: number;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      shopping_list_items: {
        Row: {
          amount_ml: number | null;
          amount_unit: string | null;
          bottle_ml: number | null;
          count: number | null;
          count_unit: string | null;
          created_at: string;
          ingredient_id: string;
          party_plan_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_ml?: number | null;
          amount_unit?: string | null;
          bottle_ml?: number | null;
          count?: number | null;
          count_unit?: string | null;
          created_at?: string;
          ingredient_id: string;
          party_plan_id?: string | null;
          user_id: string;
        };
        Update: {
          amount_ml?: number | null;
          amount_unit?: string | null;
          bottle_ml?: number | null;
          count?: number | null;
          count_unit?: string | null;
          created_at?: string;
          ingredient_id?: string;
          party_plan_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shopping_list_items_ingredient_id_fkey";
            columns: ["ingredient_id"];
            isOneToOne: false;
            referencedRelation: "ingredients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shopping_list_items_party_plan_id_fkey";
            columns: ["party_plan_id"];
            isOneToOne: false;
            referencedRelation: "party_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      supported_locales: {
        Row: {
          code: string;
          text_search_config: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          text_search_config: string;
        };
        Update: {
          code?: string;
          text_search_config?: string;
        };
        Relationships: [];
      };
      tag_translations: {
        Row: {
          created_at: string;
          locale: string;
          name: string;
          tag_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          locale: string;
          name: string;
          tag_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          locale?: string;
          name?: string;
          tag_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tag_translations_locale_fkey";
            columns: ["locale"];
            isOneToOne: false;
            referencedRelation: "supported_locales";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "tag_translations_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
      tags: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          name: string;
          normalized_name: string | null;
          taste_axis: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kind?: string;
          name: string;
          normalized_name?: never;
          taste_axis?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          name?: string;
          normalized_name?: never;
          taste_axis?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      unlock_dismissals: {
        Row: {
          created_at: string;
          ingredient_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ingredient_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          ingredient_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "unlock_dismissals_ingredient_id_fkey";
            columns: ["ingredient_id"];
            isOneToOne: false;
            referencedRelation: "ingredients";
            referencedColumns: ["id"];
          },
        ];
      };
      user_blocks: {
        Row: {
          blocked_id: string;
          blocker_id: string;
          created_at: string;
        };
        ComputedFields: never;
        Insert: {
          blocked_id: string;
          blocker_id?: string;
          created_at?: string;
        };
        Update: {
          blocked_id?: string;
          blocker_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      user_display_name_moderation: {
        Row: {
          candidate_count: number;
          candidate_window_started_at: string | null;
          changed_at: string | null;
          claimed_at: string | null;
          first_rename_used: boolean;
          flag_note: string | null;
          flag_window_started_at: string | null;
          flagged_count: number;
          pending_display_name: string | null;
          screened_at: string | null;
          screening_attempts: number;
          status: Database["public"]["Enums"]["moderation_status"] | null;
          submitted_at: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          candidate_count?: number;
          candidate_window_started_at?: string | null;
          changed_at?: string | null;
          claimed_at?: string | null;
          first_rename_used?: boolean;
          flag_note?: string | null;
          flag_window_started_at?: string | null;
          flagged_count?: number;
          pending_display_name?: string | null;
          screened_at?: string | null;
          screening_attempts?: number;
          status?: Database["public"]["Enums"]["moderation_status"] | null;
          submitted_at?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          candidate_count?: number;
          candidate_window_started_at?: string | null;
          changed_at?: string | null;
          claimed_at?: string | null;
          first_rename_used?: boolean;
          flag_note?: string | null;
          flag_window_started_at?: string | null;
          flagged_count?: number;
          pending_display_name?: string | null;
          screened_at?: string | null;
          screening_attempts?: number;
          status?: Database["public"]["Enums"]["moderation_status"] | null;
          submitted_at?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_gear: {
        Row: {
          glass_families: string[] | null;
          only_my_gear: boolean;
          tools: string[] | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          glass_families?: string[] | null;
          only_my_gear?: boolean;
          tools?: string[] | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          glass_families?: string[] | null;
          only_my_gear?: boolean;
          tools?: string[] | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_preferences: {
        Row: {
          bartender_mode_enabled: boolean;
          display_name: string | null;
          is_admin: boolean;
          locale: string | null;
          submissions_blocked_at: string | null;
          theme: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          bartender_mode_enabled?: boolean;
          display_name?: string | null;
          is_admin?: boolean;
          locale?: string | null;
          submissions_blocked_at?: string | null;
          theme?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          bartender_mode_enabled?: boolean;
          display_name?: string | null;
          is_admin?: boolean;
          locale?: string | null;
          submissions_blocked_at?: string | null;
          theme?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_preferences_locale_fkey";
            columns: ["locale"];
            isOneToOne: false;
            referencedRelation: "supported_locales";
            referencedColumns: ["code"];
          },
        ];
      };
      user_taste_profile: {
        Row: {
          bitter: number;
          boozy: number;
          creamy: number;
          fruity: number;
          refreshing: number;
          sour: number;
          spicy: number;
          sweet: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          bitter?: number;
          boozy?: number;
          creamy?: number;
          fruity?: number;
          refreshing?: number;
          sour?: number;
          spicy?: number;
          sweet?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          bitter?: number;
          boozy?: number;
          creamy?: number;
          fruity?: number;
          refreshing?: number;
          sour?: number;
          spicy?: number;
          sweet?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      mocktail_safe_recipes: {
        Row: {
          id: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string | null;
        };
        Update: {
          id?: string | null;
        };
        Relationships: [];
      };
      mocktail_version_recipes: {
        Row: {
          id: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string | null;
        };
        Update: {
          id?: string | null;
        };
        Relationships: [];
      };
      mocktail_visible_ingredients: {
        Row: {
          id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      pinned_recipes_visible: {
        Row: {
          bar_recipe_id: string | null;
          id: string | null;
          pinned_at: string | null;
          recipe_id: string | null;
          sort_order: number | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          bar_recipe_id?: string | null;
          id?: string | null;
          pinned_at?: string | null;
          recipe_id?: string | null;
          sort_order?: number | null;
          user_id?: string | null;
        };
        Update: {
          bar_recipe_id?: string | null;
          id?: string | null;
          pinned_at?: string | null;
          recipe_id?: string | null;
          sort_order?: number | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pinned_recipes_bar_recipe_id_fkey";
            columns: ["bar_recipe_id"];
            isOneToOne: false;
            referencedRelation: "bar_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pinned_recipes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pinned_recipes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pinned_recipes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pinned_recipes_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      recipe_taste_axes: {
        Row: {
          axis: string | null;
          recipe_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "recipe_tags_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_safe_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_tags_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "mocktail_version_recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_tags_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipe_tags_recipe_id_fkey";
            columns: ["recipe_id"];
            isOneToOne: false;
            referencedRelation: "recipes_localized";
            referencedColumns: ["id"];
          },
        ];
      };
      recipes_localized: {
        Row: {
          alcoholic_status: string | null;
          created_at: string | null;
          deleted_at: string | null;
          difficulty: string | null;
          glass: string | null;
          id: string | null;
          image_url: string | null;
          instructions: string | null;
          name: string | null;
          region: string | null;
          source_id: string | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      _upsert_recipe_core: {
        Args: {
          p_alcoholic_status: string;
          p_extra_tools?: string[];
          p_fame_score: number;
          p_flavor_profile: Json;
          p_glass: string;
          p_ingredients: Json;
          p_instructions: string;
          p_method: string;
          p_name: string;
          p_new_recipe_id: string;
          p_recipe_id: string;
          p_region: string;
          p_set_extra_tools?: boolean;
          p_set_fame_score: boolean;
          p_set_method: boolean;
          p_source: string;
          p_source_id: string;
          p_submitted_by: string;
          p_tags: Json;
        };
        Returns: string;
      };
      accept_bar_invite: {
        Args: { p_invite_id: string };
        Returns: {
          bar_id: string;
          joined_at: string;
          role: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "bar_members";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      acknowledge_recipe_version_original: {
        Args: { p_id: string };
        Returns: Json;
      };
      active_seasonal_collection: {
        Args: {
          local_date?: string;
          locale?: string;
          mocktails_only?: boolean;
          page_limit?: number;
        };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          collection_description: string;
          collection_kind: string;
          collection_name: string;
          collection_slug: string;
          id: string;
          image_url: string;
          name: string;
        }[];
      };
      admin_approve_display_name: {
        Args: { p_submitted_at: string; p_user_id: string };
        Returns: string;
      };
      admin_approve_recipe_submission: {
        Args: {
          p_alcoholic_status: string;
          p_bartender_tip?: string;
          p_expected_updated_at: string;
          p_extra_tools?: string[];
          p_fame_score?: number;
          p_flavor_profile?: Json;
          p_glass: string;
          p_image_url?: string;
          p_ingredients: Json;
          p_instructions: string;
          p_method?: string;
          p_name: string;
          p_recipe_id: string;
          p_region: string;
          p_set_extra_tools?: boolean;
          p_set_fame_score?: boolean;
          p_set_method?: boolean;
          p_submission_id: string;
          p_tags: Json;
        };
        Returns: string;
      };
      admin_clear_ingredient_substitutes_review: {
        Args: { p_ingredient_id: string };
        Returns: undefined;
      };
      admin_clear_moderation: {
        Args: {
          p_comment_id: string;
          p_photo_id?: string;
          p_target_kind: string;
        };
        Returns: Json;
      };
      admin_delete_comment_photo: {
        Args: { p_photo_id: string };
        Returns: Json;
      };
      admin_delete_glossary_term: {
        Args: { p_term_id: string };
        Returns: undefined;
      };
      admin_delete_recipe: { Args: { p_recipe_id: string }; Returns: undefined };
      admin_display_name_review_candidates: {
        Args: Record<PropertyKey, never>;
        Returns: {
          label: string;
          submitted_at: string;
          user_id: string;
        }[];
      };
      admin_display_name_review_queue: {
        Args: {
          p_cursor_label?: string;
          p_cursor_submitted_at?: string;
          p_cursor_user_id?: string;
          p_limit?: number;
        };
        Returns: Json;
      };
      admin_fetch_recipe_submission: {
        Args: { p_id: string };
        Returns: {
          alcoholic_status: string;
          approved_recipe_id: string;
          author_blocked: boolean;
          author_display_name: string;
          author_id: string;
          based_on: Json;
          created_at: string;
          glass: string;
          id: string;
          ingredients: Json;
          instructions: string;
          locale: string;
          name: string;
          note: string;
          photo_path: string;
          photo_screening: string;
          rejection_reason: string;
          reviewed_at: string;
          screening_attempts: number;
          screening_note: string;
          similar_recipes: Json;
          status: string;
          submitted_at: string;
          text_screening: string;
          updated_at: string;
        }[];
      };
      admin_list_ingredient_substitutes: {
        Args: {
          p_doesnt_fit?: boolean;
          p_missing_na?: boolean;
          p_not_reviewed?: boolean;
          p_page?: number;
          p_query?: string;
          p_translations_pending?: boolean;
          p_used_live?: boolean;
        };
        Returns: {
          bar_count: number;
          category: string;
          doesnt_fit: boolean;
          id: string;
          na_count: number;
          name: string;
          reviewed_at: string;
          source: string;
          total_count: number;
          translations_pending: boolean;
        }[];
      };
      admin_list_recipe_submissions: {
        Args: {
          p_cursor_at?: string;
          p_cursor_id?: string;
          p_limit?: number;
          p_status: string;
        };
        Returns: {
          author_display_name: string;
          author_id: string;
          id: string;
          locale: string;
          name: string;
          photo_path: string;
          photo_screening: string;
          reviewed_at: string;
          submitted_at: string;
          text_screening: string;
          updated_at: string;
        }[];
      };
      admin_reject_recipe_submission: {
        Args: { p_expected_updated_at: string; p_id: string; p_reason: string };
        Returns: {
          updated_at: string;
        }[];
      };
      admin_reset_display_name: {
        Args: { p_submitted_at: string; p_user_id: string };
        Returns: string;
      };
      admin_reset_recipe_to_source: {
        Args: { p_recipe_id: string };
        Returns: undefined;
      };
      admin_review_candidates: {
        Args: Record<PropertyKey, never>;
        Returns: {
          comment_id: string;
          review_group: number;
          sort_at: string;
        }[];
      };
      admin_review_count: { Args: Record<PropertyKey, never>; Returns: number };
      admin_review_queue: {
        Args: {
          p_cursor_group?: number;
          p_cursor_id?: string;
          p_cursor_sort_at?: string;
          p_limit?: number;
        };
        Returns: Json;
      };
      admin_review_target_json: {
        Args: {
          p_comment_id: string;
          p_flag_categories: string[];
          p_flag_reason: Database["public"]["Enums"]["moderation_flag_reason"];
          p_kind: Database["public"]["Enums"]["report_target_kind"];
          p_photo_id: string;
          p_status: Database["public"]["Enums"]["moderation_status"];
        };
        Returns: Json;
      };
      admin_save_glossary_term: {
        Args: {
          p_expected_updated_at?: string;
          p_term: Json;
          p_term_id?: string;
        };
        Returns: Json;
      };
      admin_set_glossary_term_linked: {
        Args: {
          p_expected_updated_at: string;
          p_linked: boolean;
          p_term_id: string;
        };
        Returns: Json;
      };
      admin_set_ingredient_allergens: {
        Args: { p_allergens: string[]; p_ingredient_id: string };
        Returns: undefined;
      };
      admin_set_ingredient_price_tier: {
        Args: { p_id: string; p_tier?: string };
        Returns: undefined;
      };
      admin_set_ingredient_strength: {
        Args: { p_abv?: number; p_id: string; p_volume_role?: string };
        Returns: undefined;
      };
      admin_set_ingredient_substitutes: {
        Args: { p_ingredient_id: string; p_swaps: Json };
        Returns: undefined;
      };
      admin_set_ingredient_syrup_kind: {
        Args: { p_ingredient_id: string; p_kind: string };
        Returns: undefined;
      };
      admin_set_recipe_image: {
        Args: { p_hero_url: string; p_recipe_id: string };
        Returns: undefined;
      };
      admin_set_recipe_notes: {
        Args: {
          p_bartender_tip: string;
          p_drink_style: string;
          p_drink_style_note: string;
          p_presentation_tip: string;
          p_recipe_id: string;
        };
        Returns: undefined;
      };
      admin_set_recipe_pairings: {
        Args: { p_food_ids: string[]; p_recipe_id: string };
        Returns: undefined;
      };
      admin_set_recipe_translation_notes: {
        Args: {
          p_bartender_tip: string;
          p_drink_style_note: string;
          p_locale: string;
          p_presentation_tip: string;
          p_recipe_id: string;
        };
        Returns: undefined;
      };
      admin_set_submission_block: {
        Args: { p_blocked: boolean; p_submission_id: string };
        Returns: {
          blocked: boolean;
        }[];
      };
      admin_upsert_recipe: {
        Args: {
          p_alcoholic_status: string;
          p_extra_tools?: string[];
          p_fame_score?: number;
          p_flavor_profile?: Json;
          p_glass: string;
          p_ingredients: Json;
          p_instructions: string;
          p_method?: string;
          p_name: string;
          p_recipe_id: string;
          p_region: string;
          p_set_extra_tools?: boolean;
          p_set_fame_score?: boolean;
          p_set_method?: boolean;
          p_tags: Json;
        };
        Returns: string;
      };
      apply_auto_recipe_pairings: {
        Args: { proposals: Json };
        Returns: string[];
      };
      apply_display_name: {
        Args: { p_name: string; p_user_id: string };
        Returns: Json;
      };
      apply_fame_on_arrival: { Args: { proposals: Json }; Returns: undefined };
      apply_ingredient_allergens: {
        Args: { proposals: Json };
        Returns: undefined;
      };
      apply_ingredient_price_tiers: { Args: { proposals: Json }; Returns: Json };
      apply_ingredient_strength: {
        Args: { proposals: Json };
        Returns: undefined;
      };
      apply_measure_review: { Args: { fixes: Json }; Returns: Json };
      apply_recipe_notes: { Args: { p_proposals: Json }; Returns: Json };
      apply_recipe_pairings: { Args: { proposals: Json }; Returns: undefined };
      apply_recipe_translation_notes: {
        Args: { p_locale: string; p_proposals: Json };
        Returns: Json;
      };
      apply_region_proposals: { Args: { proposals: Json }; Returns: undefined };
      buy_shopping_list_item: {
        Args: { p_ingredient_id: string };
        Returns: {
          created_at: string;
          ingredient_id: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "pantry_items";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      can_view_comment: { Args: { p_comment_id: string }; Returns: boolean };
      can_view_comment_photo_object: {
        Args: { p_name: string };
        Returns: boolean;
      };
      claim_pending_comment_photos: {
        Args: { p_limit?: number; p_photo_id?: string };
        Returns: {
          id: string;
          storage_path: string;
        }[];
      };
      claim_pending_display_names: {
        Args: { p_limit?: number; p_user_id?: string };
        Returns: {
          candidate: string;
          submitted_at: string;
          user_id: string;
        }[];
      };
      claim_pending_recipe_submissions: {
        Args: { p_limit?: number; p_submission_id?: string };
        Returns: {
          alcoholic_status: string;
          glass: string;
          id: string;
          ingredients: Json;
          instructions: string;
          name: string;
          note: string;
          photo_path: string;
          submitted_at: string;
        }[];
      };
      classic_recipes: {
        Args: { locale?: string; mocktails_only?: boolean; page_limit?: number };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          id: string;
          image_url: string;
          name: string;
        }[];
      };
      collection_id_for_token: { Args: { p_token: string }; Returns: string };
      comment_guest_visible: {
        Args: { p_comment_id: string };
        Returns: boolean;
      };
      comment_own_visible: { Args: { p_comment_id: string }; Returns: boolean };
      comment_photo_uploads_last_24h: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      comment_with_photos_json: {
        Args: { p_comment_id: string };
        Returns: Json;
      };
      copy_shared_collection: {
        Args: { p_token: string };
        Returns: {
          copied_count: number;
          new_collection_id: string;
        }[];
      };
      creator_page_status: { Args: { p_user_id: string }; Returns: string };
      creator_page_visibility: { Args: { p_user_id: string }; Returns: string };
      delete_expired_rejected_recipe_submissions: {
        Args: { p_dry_run?: boolean; p_limit: number };
        Returns: {
          id: string;
          photo_path: string;
        }[];
      };
      delete_old_recipe_submission_usage: {
        Args: { p_dry_run?: boolean };
        Returns: number;
      };
      drink_of_the_day: {
        Args: { local_date?: string; locale?: string; mocktails_only?: boolean };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          id: string;
          image_url: string;
          name: string;
        }[];
      };
      edit_comment: {
        Args: { p_body: string; p_comment_id: string; p_photos: Json };
        Returns: Json;
      };
      fetch_bar_recipe_detail: {
        Args: { p_bar_recipe_id: string };
        Returns: {
          bar_id: string;
          base_recipe_id: string;
          garnish: string;
          glass: string;
          ice: string;
          id: string;
          ingredients: Json;
          instructions: string;
          method: string;
          name: string;
          straining: string;
        }[];
      };
      fetch_bar_service_data: {
        Args: { p_bar_id: string };
        Returns: {
          house_recipes: Json;
          menu: Json;
          stock_86: Json;
          substitutes: Json;
        }[];
      };
      fetch_collection_recipes: {
        Args: {
          p_collection_id: string;
          p_locale?: string;
          p_mocktails_only?: boolean;
          p_page_limit?: number;
          p_page_offset?: number;
        };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          id: string;
          image_url: string;
          name: string;
        }[];
      };
      fetch_collections: {
        Args: { p_mocktails_only?: boolean };
        Returns: {
          cover_image_url: string;
          id: string;
          name: string;
          share_token: string;
          updated_at: string;
          visible_count: number;
        }[];
      };
      fetch_creator_recipes: {
        Args: {
          p_locale?: string;
          p_mocktails_only?: boolean;
          p_page_limit?: number;
          p_page_offset?: number;
          p_public_id: string;
        };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          created_at: string;
          id: string;
          image_url: string;
          name: string;
          rating_average: number;
          rating_count: number;
        }[];
      };
      fetch_favorite_recipes: {
        Args: {
          p_locale?: string;
          p_mocktails_only?: boolean;
          p_page_limit?: number;
          p_page_offset?: number;
        };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          id: string;
          image_url: string;
          name: string;
        }[];
      };
      fetch_favorites_summary: {
        Args: { p_mocktails_only?: boolean };
        Returns: {
          cover_image_url: string;
          visible_count: number;
        }[];
      };
      fetch_glossary: {
        Args: { p_locale: string };
        Returns: {
          definition: string;
          forms: string[];
          learn_article: Json;
          name: string;
          slug: string;
        }[];
      };
      fetch_made_it_entries: {
        Args: {
          p_locale?: string;
          p_mocktails_only?: boolean;
          p_page_limit?: number;
          p_page_offset?: number;
        };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          comment: string;
          created_at: string;
          id: string;
          image_url: string;
          made_on: string;
          name: string;
          recipe_id: string;
        }[];
      };
      fetch_made_it_summary: {
        Args: { p_mocktails_only?: boolean };
        Returns: {
          cover_image_url: string;
          drink_count: number;
          make_count: number;
        }[];
      };
      fetch_my_recipe_submission: {
        Args: { p_id?: string };
        Returns: {
          alcoholic_status: string;
          approved_recipe_id: string;
          blocked: boolean;
          glass: string;
          id: string;
          ingredients: Json;
          instructions: string;
          locale: string;
          name: string;
          needs_display_name: boolean;
          note: string;
          photo_path: string;
          rejection_reason: string;
          source_version_id: string;
          status: string;
          updated_at: string;
        }[];
      };
      fetch_my_recipe_submissions: {
        Args: {
          p_cursor_id?: string;
          p_cursor_submitted_at?: string;
          p_limit?: number;
          p_locale?: string;
        };
        Returns: {
          approved_recipe_id: string;
          id: string;
          name: string;
          photo_path: string;
          recipe_base_name: string;
          recipe_image_url: string;
          recipe_name: string;
          recipe_removed: boolean;
          rejection_reason: string;
          reviewed_at: string;
          status: string;
          submitted_at: string;
          updated_at: string;
        }[];
      };
      fetch_my_recipe_versions: {
        Args: { p_locale?: string; p_mocktails_only?: boolean };
        Returns: {
          id: string;
          name: string;
          original_base_name: string;
          original_display_name: string;
          original_image_url: string;
          original_visible: boolean;
          recipe_id: string;
          submission: Json;
          updated_at: string;
        }[];
      };
      fetch_pantry_items: {
        Args: { p_locale?: string; p_mocktails_only?: boolean };
        Returns: {
          ingredient_id: string;
          made_on: string;
          name: string;
          syrup_kind: string;
          variant: string;
        }[];
      };
      fetch_recipe_detail: {
        Args: { p_id: string; p_locale?: string };
        Returns: {
          alcoholic_status: string;
          bartender_tip: string;
          base_name: string;
          based_on: Json;
          creator_public_id: string;
          difficulty: string;
          drink_style: string;
          drink_style_note: string;
          food_pairings: Json;
          glass: string;
          id: string;
          image_url: string;
          ingredients: Json;
          instructions: string;
          instructions_locale: string;
          is_cocktaildb_recipe: boolean;
          is_community: boolean;
          is_favorited: boolean;
          method: string;
          mocktail_safe: boolean;
          name: string;
          presentation_tip: string;
          straining: string;
          submitted_by_name: string;
          taste_tags: string[];
        }[];
      };
      fetch_recipe_journal: {
        Args: { p_recipe_id: string };
        Returns: {
          last_made_on: string;
          latest: Json;
          make_count: number;
          note_body: string;
        }[];
      };
      fetch_recipe_version: {
        Args: { p_id: string; p_locale?: string; p_mocktails_only?: boolean };
        Returns: {
          created_at: string;
          id: string;
          instructions: string;
          lines: Json;
          mocktail_safe: boolean;
          name: string;
          origin: string;
          original_alcoholic_status: string;
          original_base_name: string;
          original_changed: boolean;
          original_display_name: string;
          original_glass: string;
          original_image_url: string;
          original_name: string;
          original_visible: boolean;
          recipe_id: string;
          submission: Json;
          updated_at: string;
        }[];
      };
      fetch_recipe_versions: {
        Args: {
          p_locale?: string;
          p_mocktails_only?: boolean;
          p_recipe_id: string;
        };
        Returns: {
          created_at: string;
          id: string;
          instructions: string;
          lines: Json;
          name: string;
          origin: string;
          original_changed: boolean;
          submission: Json;
          updated_at: string;
        }[];
      };
      fetch_recipes_by_ids: {
        Args: { p_ids: string[]; p_locale?: string; p_mocktails_only?: boolean };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          id: string;
          image_url: string;
          name: string;
        }[];
      };
      fetch_shared_collection: {
        Args: { p_token: string };
        Returns: {
          cover_base_name: string;
          cover_name: string;
          cover_recipe_id: string;
          name: string;
          owned_collection_id: string;
          owner_display_name: string;
        }[];
      };
      fetch_shared_collection_recipes: {
        Args: {
          p_locale?: string;
          p_mocktails_only?: boolean;
          p_page_limit?: number;
          p_page_offset?: number;
          p_token: string;
        };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          id: string;
          image_url: string;
          name: string;
        }[];
      };
      fetch_shared_party_plan: {
        Args: { p_token: string };
        Returns: {
          cover_base_name: string;
          cover_name: string;
          cover_recipe_id: string;
          drinks: Json;
          drinks_per_guest: number;
          guest_count: number;
          name: string;
          owned_plan_id: string;
          owner_display_name: string;
          party_date: string;
          unit: string;
        }[];
      };
      fetch_shopping_list_items: {
        Args: { p_locale?: string; p_mocktails_only?: boolean };
        Returns: {
          amount_ml: number;
          amount_unit: string;
          bottle_ml: number;
          count: number;
          count_unit: string;
          ingredient_id: string;
          name: string;
          party_plan_id: string;
          party_plan_name: string;
        }[];
      };
      flag_stale_pending_photos: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      get_creator_page: {
        Args: { p_mocktails_only?: boolean; p_public_id: string };
        Returns: {
          comment_count: number;
          contributor_since: string;
          display_name: string;
          is_owner: boolean;
          owner_status: string;
          public_id: string;
          rating_average: number;
          rating_count: number;
          recipe_count: number;
        }[];
      };
      get_display_names: {
        Args: { p_user_ids: string[] };
        Returns: {
          display_name: string;
          user_id: string;
        }[];
      };
      get_my_creator_page: {
        Args: Record<PropertyKey, never>;
        Returns: {
          hidden: boolean;
          public_id: string;
          status: string;
        }[];
      };
      get_my_display_name: { Args: Record<PropertyKey, never>; Returns: Json };
      glass_family_of: { Args: { glass: string }; Returns: string };
      has_cjk: { Args: { t: string }; Returns: boolean };
      import_catalog: {
        Args: {
          drinks: Json;
          hidden_source_ids?: string[];
          merges?: Json;
          staple_names?: string[];
        };
        Returns: Json;
      };
      import_custom_recipes: { Args: { recipes: Json }; Returns: Json };
      insert_creator_page: {
        Args: { p_created_at?: string; p_user_id: string };
        Returns: undefined;
      };
      insert_new_comment_photo: {
        Args: {
          p_comment_id: string;
          p_item: Json;
          p_position: number;
          p_user_id: string;
        };
        Returns: undefined;
      };
      is_alcoholic_category: { Args: { category: string }; Returns: boolean };
      is_bar_creator: { Args: { p_bar_id: string }; Returns: boolean };
      is_bar_member: {
        Args: { p_bar_id: string; p_required_role?: string };
        Returns: boolean;
      };
      is_candidate_still_idle: { Args: { p_user_id: string }; Returns: boolean };
      is_comment_photo_referenced: {
        Args: { p_name: string };
        Returns: boolean;
      };
      is_current_user_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      is_recipe_image_referenced: { Args: { p_name: string }; Returns: boolean };
      list_live_creator_pages: {
        Args: Record<PropertyKey, never>;
        Returns: {
          last_modified: string;
          public_id: string;
        }[];
      };
      list_my_pending_invites: {
        Args: Record<PropertyKey, never>;
        Returns: {
          bar_id: string;
          bar_name: string;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string;
          status: string;
        }[];
      };
      list_orphan_comment_photos: {
        Args: { p_limit: number };
        Returns: string[];
      };
      list_orphan_recipe_images: {
        Args: { p_limit: number };
        Returns: string[];
      };
      list_orphan_recipe_submission_photos: {
        Args: { p_limit: number };
        Returns: string[];
      };
      list_popular_regions: {
        Args: { mocktails_only?: boolean };
        Returns: {
          region_name: string;
        }[];
      };
      list_unlock_dismissals: {
        Args: { locale?: string; mocktails_only?: boolean };
        Returns: {
          dismissed_at: string;
          ingredient_id: string;
          name: string;
          unlock_count: number;
        }[];
      };
      locale_search_config: { Args: { p_locale: string }; Returns: unknown };
      match_recipes_to_pantry: {
        Args: {
          locale?: string;
          max_ratio?: number;
          mocktails_only?: boolean;
          page_limit?: number;
          page_offset?: number;
          use_gear?: boolean;
        };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          hidden_by_gear: number;
          id: string;
          image_url: string;
          missing_glass_family: string;
          missing_ingredients: Json;
          missing_ratio: number;
          missing_tools: string[];
          name: string;
          version: string;
        }[];
      };
      merge_alias_names: {
        Args: { p_locale: string };
        Returns: {
          alias: string;
          recipe_id: string;
        }[];
      };
      mocktail_version_available: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      move_collection_recipe: {
        Args: {
          p_before_recipe_id?: string;
          p_collection_id: string;
          p_recipe_id: string;
        };
        Returns: undefined;
      };
      my_taste_weights: {
        Args: { mocktails_only?: boolean };
        Returns: {
          axis: string;
          weight: number;
        }[];
      };
      my_version_submissions: {
        Args: { p_version_ids: string[] };
        Returns: {
          approved_recipe_id: string;
          approved_recipe_removed: boolean;
          id: string;
          rejection_reason: string;
          source_version_id: string;
          status: string;
        }[];
      };
      new_creator_public_id: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      normalize_comment_body: { Args: { p_body: string }; Returns: string };
      normalize_comment_photo_alt: { Args: { p_item: Json }; Returns: string };
      normalize_recipe_submission_ingredients: {
        Args: { p: Json };
        Returns: Json;
      };
      party_plan_id_for_token: { Args: { p_token: string }; Returns: string };
      photo_own_visible: { Args: { p_photo_id: string }; Returns: boolean };
      popular_recipes_by_region: {
        Args: {
          locale?: string;
          mocktails_only?: boolean;
          region_filter: string;
        };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          id: string;
          image_url: string;
          name: string;
          popularity_rank: number;
        }[];
      };
      post_comment: {
        Args: { p_body?: string; p_photos?: Json; p_recipe_id: string };
        Returns: Json;
      };
      rank_unlock_ingredients: {
        Args: {
          locale?: string;
          mocktails_only?: boolean;
          result_limit?: number;
        };
        Returns: {
          ingredient_id: string;
          name: string;
          on_shopping_list: boolean;
          preview_recipes: Json;
          unlock_count: number;
        }[];
      };
      recipe_content_fingerprint: {
        Args: { p_recipe_id: string };
        Returns: string;
      };
      recipe_creator_public_id: {
        Args: { p_recipe_id: string };
        Returns: string;
      };
      recipe_is_visible: { Args: { p_recipe_id: string }; Returns: boolean };
      recipe_rating_summary: {
        Args: { p_recipe_id: string };
        Returns: {
          average: number;
          count: number;
        }[];
      };
      recipe_submission_ingredients_valid: {
        Args: { p: Json };
        Returns: boolean;
      };
      recipe_submitted_by_name: {
        Args: { p_recipe_id: string };
        Returns: string;
      };
      recipe_version_lines_json: {
        Args: { p_locale: string; p_version_id: string };
        Returns: Json;
      };
      recommend_recipes: {
        Args: {
          current_recipe_id?: string;
          locale?: string;
          mocktails_only?: boolean;
          page_limit?: number;
          page_offset?: number;
          recent_recipe_ids?: string[];
        };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          id: string;
          image_url: string;
          is_fallback: boolean;
          name: string;
          score: number;
        }[];
      };
      recompute_popularity_ranks: {
        Args: { p_regions: string[] };
        Returns: undefined;
      };
      record_display_name_screening: {
        Args: {
          p_note?: string;
          p_outcome: string;
          p_submitted_at: string;
          p_user_id: string;
        };
        Returns: string;
      };
      record_photo_screening: {
        Args: { p_categories?: string[]; p_outcome: string; p_photo_id: string };
        Returns: Database["public"]["Enums"]["moderation_status"];
      };
      record_recipe_submission_screening: {
        Args: {
          p_note?: string;
          p_outcome: string;
          p_photo_screening?: string;
          p_submission_id: string;
          p_submitted_at: string;
          p_text_screening?: string;
        };
        Returns: string;
      };
      release_ai_generation_slot: {
        Args: { p_day: string; p_ip_hash: string; p_user_id: string };
        Returns: undefined;
      };
      report_content: {
        Args: {
          p_comment_id: string;
          p_note?: string;
          p_photo_id?: string;
          p_reason?: string;
          p_target_kind: string;
        };
        Returns: Json;
      };
      require_comment_author: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      required_tool_of: { Args: { method: string }; Returns: string };
      reserve_ai_generation_quota: {
        Args: { p_day: string; p_limit: number; p_user_id: string };
        Returns: boolean;
      };
      reserve_ai_generation_slot: {
        Args: {
          p_anon_global_limit: number;
          p_global_limit: number;
          p_ip_hash: string;
          p_ip_limit: number;
          p_is_anonymous: boolean;
          p_user_id: string;
          p_user_limit: number;
        };
        Returns: {
          day: string;
          reason: string;
          total_count: number;
        }[];
      };
      reserve_display_name_screening: {
        Args: { p_cap?: number };
        Returns: boolean;
      };
      reserve_photo_screening: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      reserve_recipe_screening: { Args: { p_cap?: number }; Returns: boolean };
      resolve_locale: { Args: { p_locale: string }; Returns: string };
      resolve_recipe_redirect: {
        Args: { p_recipe_id: string };
        Returns: string;
      };
      save_recipe_submission: {
        Args: {
          p_alcoholic_status: string;
          p_display_name?: string;
          p_glass: string;
          p_id: string;
          p_ingredients: Json;
          p_instructions: string;
          p_locale?: string;
          p_name: string;
          p_note?: string;
          p_photo_path?: string;
          p_source_version_id?: string;
        };
        Returns: {
          id: string;
          status: string;
          updated_at: string;
        }[];
      };
      save_recipe_version: {
        Args: {
          p_expected_updated_at?: string;
          p_id: string;
          p_instructions: string;
          p_lines: Json;
          p_name: string;
          p_origin?: string;
          p_recipe_id: string;
        };
        Returns: Json;
      };
      search_bartender: {
        Args: { bar_id?: string; query: string; recent_recipe_ids?: string[] };
        Returns: {
          id: string;
          kind: string;
          name: string;
          score: number;
          tier: number;
        }[];
      };
      search_fold: { Args: { t: string }; Returns: string };
      search_ingredients: {
        Args: {
          include_staples?: boolean;
          locale?: string;
          mocktails_only?: boolean;
          query?: string;
          result_limit?: number;
        };
        Returns: {
          id: string;
          name: string;
        }[];
      };
      search_recipes: {
        Args: {
          locale?: string;
          mocktail_version_only?: boolean;
          mocktails_only?: boolean;
          page_limit?: number;
          page_offset?: number;
          query?: string;
          sort_order?: string;
          status_filter?: string;
          use_gear?: boolean;
        };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          hidden_by_gear: number;
          id: string;
          image_url: string;
          missing_glass_family: string;
          missing_tools: string[];
          name: string;
        }[];
      };
      search_recipes_by_ingredients: {
        Args: { ingredient_tokens: string[] };
        Returns: {
          id: string;
          name: string;
          score: number;
        }[];
      };
      seasonal_clamp_date: { Args: { local_date: string }; Returns: string };
      seasonal_collection_members: {
        Args: { collection_id: string; mocktails_only: boolean };
        Returns: string[];
      };
      seasonal_collection_recipes: {
        Args: {
          collection_slug: string;
          locale?: string;
          mocktails_only?: boolean;
          page_limit?: number;
          page_offset?: number;
        };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          collection_description: string;
          collection_name: string;
          id: string;
          image_url: string;
          name: string;
          total_count: number;
        }[];
      };
      seasonal_collections_list: {
        Args: { locale?: string; on_date?: string };
        Returns: {
          description: string;
          drink_count: number;
          is_active: boolean;
          kind: string;
          name: string;
          slug: string;
          window_ends_on: string;
          window_starts_on: string;
        }[];
      };
      seasonal_month_day: {
        Args: { day: number; month: number; year: number };
        Returns: string;
      };
      seasonal_pick_for_date: {
        Args: { mocktails_only: boolean; on_date: string };
        Returns: string;
      };
      seasonal_window_for_date: {
        Args: { collection_id: string; on_date: string };
        Returns: {
          ends_on: string;
          starts_on: string;
        }[];
      };
      seasonal_winner_for_date: {
        Args: { mocktails_only: boolean; on_date: string };
        Returns: string;
      };
      select_idle_anonymous_accounts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
        }[];
      };
      send_party_list: {
        Args: { p_items: Json; p_plan_id: string };
        Returns: number;
      };
      set_collection_sharing: {
        Args: { p_action: string; p_collection_id: string };
        Returns: string;
      };
      set_creator_page_hidden: {
        Args: { p_hidden: boolean };
        Returns: {
          hidden: boolean;
        }[];
      };
      set_display_name: { Args: { p_name: string }; Returns: Json };
      set_party_plan_sharing: {
        Args: { p_action: string; p_plan_id: string };
        Returns: string;
      };
      similar_recipes: {
        Args: {
          locale?: string;
          mocktails_only?: boolean;
          p_recipe_id: string;
          page_limit?: number;
        };
        Returns: {
          alcoholic_status: string;
          base_name: string;
          id: string;
          image_url: string;
          name: string;
        }[];
      };
      starter_kit_catalog: {
        Args: { locale?: string; mocktails_only?: boolean };
        Returns: Json;
      };
      submit_quiz_attempt: {
        Args: { p_quiz_id: string; p_score: number; p_total: number };
        Returns: {
          completed_at: string;
          id: string;
          quiz_id: string;
          score: number;
          total: number;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "quiz_attempts";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      taste_scores: {
        Args: { mocktails_only?: boolean };
        Returns: {
          recipe_id: string;
          score: number;
        }[];
      };
      toggle_86_status: {
        Args: { p_bar_id: string; p_ingredient_id: string; p_is_86d: boolean };
        Returns: {
          bar_id: string;
          ingredient_id: string;
          is_86d: boolean;
          updated_at: string;
          updated_by: string;
        };
        SetofOptions: {
          from: "*";
          to: "bar_ingredient_stock";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      unlock_recipe_pairs: {
        Args: { p_mocktails_only: boolean };
        Returns: {
          ingredient_id: string;
          recipe_id: string;
        }[];
      };
      version_is_mocktail_safe: {
        Args: { p_version_id: string };
        Returns: boolean;
      };
      withdraw_recipe_submission: {
        Args: { p_id: string };
        Returns: {
          photo_path: string;
        }[];
      };
    };
    Enums: {
      moderation_flag_reason: "screening" | "screening_failed" | "reports";
      moderation_status: "pending" | "approved" | "flagged";
      report_reason: "spam" | "offensive" | "sexual" | "off_topic" | "other";
      report_resolution: "cleared" | "removed";
      report_target_kind: "comment" | "photo";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      moderation_flag_reason: ["screening", "screening_failed", "reports"],
      moderation_status: ["pending", "approved", "flagged"],
      report_reason: ["spam", "offensive", "sexual", "off_topic", "other"],
      report_resolution: ["cleared", "removed"],
      report_target_kind: ["comment", "photo"],
    },
  },
} as const;
