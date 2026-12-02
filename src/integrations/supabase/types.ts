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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      admin_actions: {
        Row: {
          action_type: string
          admin_id: string
          created_at: string
          id: string
          metadata: Json | null
          reason: string | null
          target_user_id: string
        }
        Insert: {
          action_type: string
          admin_id: string
          created_at?: string
          id?: string
          metadata?: Json | null
          reason?: string | null
          target_user_id: string
        }
        Update: {
          action_type?: string
          admin_id?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          reason?: string | null
          target_user_id?: string
        }
        Relationships: []
      }
      admin_announcements: {
        Row: {
          created_at: string
          id: string
          message: string
          recipient_count: number
          sent_at: string
          sent_by: string
          target_audience: Json
          title: string
        }
        Insert: {
          created_at?: string
          id?: string
          message: string
          recipient_count?: number
          sent_at?: string
          sent_by: string
          target_audience?: Json
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          recipient_count?: number
          sent_at?: string
          sent_by?: string
          target_audience?: Json
          title?: string
        }
        Relationships: []
      }
      ai_project_matches: {
        Row: {
          created_at: string
          id: string
          is_dismissed: boolean
          match_reasons: Json | null
          match_score: number
          project_id: string
          role_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_dismissed?: boolean
          match_reasons?: Json | null
          match_score?: number
          project_id: string
          role_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_dismissed?: boolean
          match_reasons?: Json | null
          match_score?: number
          project_id?: string
          role_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_project_matches_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_project_matches_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "project_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          contact_id: string | null
          created_at: string
          description: string | null
          ends_at: string
          id: string
          location: string | null
          owner_user_id: string
          starts_at: string
          status: string
          team_id: string | null
          title: string
          updated_at: string
        }
        Insert: {
          contact_id?: string | null
          created_at?: string
          description?: string | null
          ends_at: string
          id?: string
          location?: string | null
          owner_user_id: string
          starts_at: string
          status?: string
          team_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          contact_id?: string | null
          created_at?: string
          description?: string | null
          ends_at?: string
          id?: string
          location?: string | null
          owner_user_id?: string
          starts_at?: string
          status?: string
          team_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      artist_subscriptions: {
        Row: {
          amount_cents: number
          artist_user_id: string
          cancel_at_period_end: boolean | null
          created_at: string
          current_period_end: string | null
          id: string
          interval: string
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          subscriber_user_id: string
          updated_at: string
        }
        Insert: {
          amount_cents?: number
          artist_user_id: string
          cancel_at_period_end?: boolean | null
          created_at?: string
          current_period_end?: string | null
          id?: string
          interval?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          subscriber_user_id: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          artist_user_id?: string
          cancel_at_period_end?: boolean | null
          created_at?: string
          current_period_end?: string | null
          id?: string
          interval?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          subscriber_user_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "artist_subscriptions_artist_user_id_fkey"
            columns: ["artist_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "artist_subscriptions_artist_user_id_fkey"
            columns: ["artist_user_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["user_id"]
          },
        ]
      }
      blog_posts: {
        Row: {
          content: string
          cover_image_url: string | null
          created_at: string
          excerpt: string | null
          id: string
          is_published: boolean | null
          published_at: string | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          content: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          is_published?: boolean | null
          published_at?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          is_published?: boolean | null
          published_at?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      board_item_comments: {
        Row: {
          board_item_id: string
          body: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          board_item_id: string
          body: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          board_item_id?: string
          body?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "board_item_comments_board_item_id_fkey"
            columns: ["board_item_id"]
            isOneToOne: false
            referencedRelation: "board_items"
            referencedColumns: ["id"]
          },
        ]
      }
      board_items: {
        Row: {
          board_id: string
          content: Json
          created_at: string
          created_by: string | null
          end_anchor: string | null
          end_item_id: string | null
          h: number
          id: string
          is_trashed: boolean
          parent_item_id: string | null
          rotation: number
          start_anchor: string | null
          start_item_id: string | null
          stroke_color: string
          stroke_style: string
          stroke_width: number
          title: string | null
          type: string
          updated_at: string
          w: number
          x: number
          y: number
          z_index: number
        }
        Insert: {
          board_id: string
          content?: Json
          created_at?: string
          created_by?: string | null
          end_anchor?: string | null
          end_item_id?: string | null
          h?: number
          id?: string
          is_trashed?: boolean
          parent_item_id?: string | null
          rotation?: number
          start_anchor?: string | null
          start_item_id?: string | null
          stroke_color?: string
          stroke_style?: string
          stroke_width?: number
          title?: string | null
          type: string
          updated_at?: string
          w?: number
          x?: number
          y?: number
          z_index?: number
        }
        Update: {
          board_id?: string
          content?: Json
          created_at?: string
          created_by?: string | null
          end_anchor?: string | null
          end_item_id?: string | null
          h?: number
          id?: string
          is_trashed?: boolean
          parent_item_id?: string | null
          rotation?: number
          start_anchor?: string | null
          start_item_id?: string | null
          stroke_color?: string
          stroke_style?: string
          stroke_width?: number
          title?: string | null
          type?: string
          updated_at?: string
          w?: number
          x?: number
          y?: number
          z_index?: number
        }
        Relationships: [
          {
            foreignKeyName: "board_items_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "board_items_end_item_id_fkey"
            columns: ["end_item_id"]
            isOneToOne: false
            referencedRelation: "board_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "board_items_parent_item_id_fkey"
            columns: ["parent_item_id"]
            isOneToOne: false
            referencedRelation: "board_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "board_items_start_item_id_fkey"
            columns: ["start_item_id"]
            isOneToOne: false
            referencedRelation: "board_items"
            referencedColumns: ["id"]
          },
        ]
      }
      board_members: {
        Row: {
          board_id: string
          created_at: string
          role: string
          user_id: string
        }
        Insert: {
          board_id: string
          created_at?: string
          role: string
          user_id: string
        }
        Update: {
          board_id?: string
          created_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "board_members_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
        ]
      }
      boards: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_trashed: boolean
          owner_user_id: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_trashed?: boolean
          owner_user_id: string
          title?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_trashed?: boolean
          owner_user_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      book_bookmarks: {
        Row: {
          created_at: string
          id: string
          page_number: number
          title: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          page_number: number
          title?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          page_number?: number
          title?: string | null
          user_id?: string
        }
        Relationships: []
      }
      book_highlights: {
        Row: {
          created_at: string
          highlighted_text: string
          id: string
          is_important: boolean | null
          page_number: number
          user_id: string
        }
        Insert: {
          created_at?: string
          highlighted_text: string
          id?: string
          is_important?: boolean | null
          page_number: number
          user_id: string
        }
        Update: {
          created_at?: string
          highlighted_text?: string
          id?: string
          is_important?: boolean | null
          page_number?: number
          user_id?: string
        }
        Relationships: []
      }
      book_notes: {
        Row: {
          created_at: string
          id: string
          note_text: string
          page_number: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          note_text: string
          page_number: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          note_text?: string
          page_number?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      book_reading_progress: {
        Row: {
          created_at: string
          current_page: number
          id: string
          last_read_at: string
          total_pages: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          current_page?: number
          id?: string
          last_read_at?: string
          total_pages?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_page?: number
          id?: string
          last_read_at?: string
          total_pages?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      booking_pages: {
        Row: {
          availability: Json
          created_at: string
          id: string
          is_active: boolean
          meeting_length_minutes: number
          owner_user_id: string
          slug: string
          timezone: string
          title: string
          updated_at: string
        }
        Insert: {
          availability?: Json
          created_at?: string
          id?: string
          is_active?: boolean
          meeting_length_minutes?: number
          owner_user_id: string
          slug: string
          timezone?: string
          title?: string
          updated_at?: string
        }
        Update: {
          availability?: Json
          created_at?: string
          id?: string
          is_active?: boolean
          meeting_length_minutes?: number
          owner_user_id?: string
          slug?: string
          timezone?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      booking_requests: {
        Row: {
          appointment_id: string | null
          booking_page_id: string
          contact_email: string
          contact_name: string
          created_at: string
          id: string
          requested_end: string
          requested_start: string
          status: string
        }
        Insert: {
          appointment_id?: string | null
          booking_page_id: string
          contact_email: string
          contact_name: string
          created_at?: string
          id?: string
          requested_end: string
          requested_start: string
          status?: string
        }
        Update: {
          appointment_id?: string | null
          booking_page_id?: string
          contact_email?: string
          contact_name?: string
          created_at?: string
          id?: string
          requested_end?: string
          requested_start?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_requests_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_requests_booking_page_id_fkey"
            columns: ["booking_page_id"]
            isOneToOne: false
            referencedRelation: "booking_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      brand_partnerships: {
        Row: {
          about_business: string | null
          address: string | null
          application_id: string | null
          brand_logo_url: string | null
          brand_name: string
          city: string | null
          contact_email: string | null
          country: string | null
          created_at: string
          description: string | null
          display_order: number
          exclusive_offer: string | null
          featured: boolean | null
          gallery_images: string[] | null
          id: string
          is_active: boolean
          offer_code: string | null
          offer_terms: string | null
          owner_user_id: string | null
          partnership_type: string
          social_links: Json | null
          state: string | null
          updated_at: string
          website_url: string | null
        }
        Insert: {
          about_business?: string | null
          address?: string | null
          application_id?: string | null
          brand_logo_url?: string | null
          brand_name: string
          city?: string | null
          contact_email?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          exclusive_offer?: string | null
          featured?: boolean | null
          gallery_images?: string[] | null
          id?: string
          is_active?: boolean
          offer_code?: string | null
          offer_terms?: string | null
          owner_user_id?: string | null
          partnership_type?: string
          social_links?: Json | null
          state?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          about_business?: string | null
          address?: string | null
          application_id?: string | null
          brand_logo_url?: string | null
          brand_name?: string
          city?: string | null
          contact_email?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          exclusive_offer?: string | null
          featured?: boolean | null
          gallery_images?: string[] | null
          id?: string
          is_active?: boolean
          offer_code?: string | null
          offer_terms?: string | null
          owner_user_id?: string | null
          partnership_type?: string
          social_links?: Json | null
          state?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "brand_partnerships_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "partner_applications"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_reminders: {
        Row: {
          created_at: string
          event_id: string | null
          id: string
          personal_item_id: string | null
          project_id: string | null
          reminder_time: string
          sent: boolean | null
          user_id: string
        }
        Insert: {
          created_at?: string
          event_id?: string | null
          id?: string
          personal_item_id?: string | null
          project_id?: string | null
          reminder_time: string
          sent?: boolean | null
          user_id: string
        }
        Update: {
          created_at?: string
          event_id?: string | null
          id?: string
          personal_item_id?: string | null
          project_id?: string | null
          reminder_time?: string
          sent?: boolean | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_reminders_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_reminders_personal_item_id_fkey"
            columns: ["personal_item_id"]
            isOneToOne: false
            referencedRelation: "personal_calendar_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_reminders_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_tasks: {
        Row: {
          created_at: string
          due_at: string | null
          event_id: string | null
          id: string
          is_done: boolean
          personal_item_id: string | null
          project_id: string | null
          title: string
          user_id: string
        }
        Insert: {
          created_at?: string
          due_at?: string | null
          event_id?: string | null
          id?: string
          is_done?: boolean
          personal_item_id?: string | null
          project_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          created_at?: string
          due_at?: string | null
          event_id?: string | null
          id?: string
          is_done?: boolean
          personal_item_id?: string | null
          project_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_tasks_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_tasks_personal_item_id_fkey"
            columns: ["personal_item_id"]
            isOneToOne: false
            referencedRelation: "personal_calendar_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      collective_join_requests: {
        Row: {
          conversation_id: string
          created_at: string | null
          id: string
          message: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string | null
          user_id: string
        }
        Insert: {
          conversation_id: string
          created_at?: string | null
          id?: string
          message?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string | null
          id?: string
          message?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collective_join_requests_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      community_updates: {
        Row: {
          author_id: string
          category: string
          content: string
          created_at: string
          id: string
          image_url: string | null
          is_pinned: boolean
          is_published: boolean
          published_at: string | null
          title: string
          updated_at: string
        }
        Insert: {
          author_id: string
          category?: string
          content: string
          created_at?: string
          id?: string
          image_url?: string | null
          is_pinned?: boolean
          is_published?: boolean
          published_at?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          category?: string
          content?: string
          created_at?: string
          id?: string
          image_url?: string | null
          is_pinned?: boolean
          is_published?: boolean
          published_at?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      contact_contracts: {
        Row: {
          additional_parties: Json | null
          client_address: string | null
          client_email: string | null
          client_name: string | null
          client_phone: string | null
          client_responsibilities: string | null
          client_signature_url: string | null
          client_signed_at: string | null
          confidentiality_duration: string | null
          confidentiality_enabled: boolean | null
          confidentiality_terms: string | null
          contract_number: string
          created_at: string
          deliverables: string | null
          early_termination_fee: number | null
          estimated_completion_date: string | null
          exclusions: string | null
          force_majeure_enabled: boolean | null
          force_majeure_terms: string | null
          governing_law_country: string | null
          governing_law_state: string | null
          id: string
          indemnification_terms: string | null
          late_fee_percentage: number | null
          limitation_of_liability: string | null
          owner_user_id: string
          ownership_after_payment: string | null
          ownership_before_payment: string | null
          payment_methods: string | null
          payment_schedule: string | null
          payment_type: string | null
          pdf_url: string | null
          pipeline_item_id: string
          portfolio_rights: boolean | null
          project_start_date: string | null
          provider_address: string | null
          provider_email: string | null
          provider_name: string | null
          provider_phone: string | null
          provider_signature_url: string | null
          provider_signed_at: string | null
          recipient_email: string | null
          recipient_phone: string | null
          refund_policy: string | null
          revision_cost: number | null
          revisions_included: number | null
          scope_description: string | null
          sent_at: string | null
          sent_via: string | null
          status: string
          termination_notice_days: number | null
          termination_terms: string | null
          timeline_milestones: string | null
          title: string
          total_price: number | null
          updated_at: string
        }
        Insert: {
          additional_parties?: Json | null
          client_address?: string | null
          client_email?: string | null
          client_name?: string | null
          client_phone?: string | null
          client_responsibilities?: string | null
          client_signature_url?: string | null
          client_signed_at?: string | null
          confidentiality_duration?: string | null
          confidentiality_enabled?: boolean | null
          confidentiality_terms?: string | null
          contract_number: string
          created_at?: string
          deliverables?: string | null
          early_termination_fee?: number | null
          estimated_completion_date?: string | null
          exclusions?: string | null
          force_majeure_enabled?: boolean | null
          force_majeure_terms?: string | null
          governing_law_country?: string | null
          governing_law_state?: string | null
          id?: string
          indemnification_terms?: string | null
          late_fee_percentage?: number | null
          limitation_of_liability?: string | null
          owner_user_id: string
          ownership_after_payment?: string | null
          ownership_before_payment?: string | null
          payment_methods?: string | null
          payment_schedule?: string | null
          payment_type?: string | null
          pdf_url?: string | null
          pipeline_item_id: string
          portfolio_rights?: boolean | null
          project_start_date?: string | null
          provider_address?: string | null
          provider_email?: string | null
          provider_name?: string | null
          provider_phone?: string | null
          provider_signature_url?: string | null
          provider_signed_at?: string | null
          recipient_email?: string | null
          recipient_phone?: string | null
          refund_policy?: string | null
          revision_cost?: number | null
          revisions_included?: number | null
          scope_description?: string | null
          sent_at?: string | null
          sent_via?: string | null
          status?: string
          termination_notice_days?: number | null
          termination_terms?: string | null
          timeline_milestones?: string | null
          title: string
          total_price?: number | null
          updated_at?: string
        }
        Update: {
          additional_parties?: Json | null
          client_address?: string | null
          client_email?: string | null
          client_name?: string | null
          client_phone?: string | null
          client_responsibilities?: string | null
          client_signature_url?: string | null
          client_signed_at?: string | null
          confidentiality_duration?: string | null
          confidentiality_enabled?: boolean | null
          confidentiality_terms?: string | null
          contract_number?: string
          created_at?: string
          deliverables?: string | null
          early_termination_fee?: number | null
          estimated_completion_date?: string | null
          exclusions?: string | null
          force_majeure_enabled?: boolean | null
          force_majeure_terms?: string | null
          governing_law_country?: string | null
          governing_law_state?: string | null
          id?: string
          indemnification_terms?: string | null
          late_fee_percentage?: number | null
          limitation_of_liability?: string | null
          owner_user_id?: string
          ownership_after_payment?: string | null
          ownership_before_payment?: string | null
          payment_methods?: string | null
          payment_schedule?: string | null
          payment_type?: string | null
          pdf_url?: string | null
          pipeline_item_id?: string
          portfolio_rights?: boolean | null
          project_start_date?: string | null
          provider_address?: string | null
          provider_email?: string | null
          provider_name?: string | null
          provider_phone?: string | null
          provider_signature_url?: string | null
          provider_signed_at?: string | null
          recipient_email?: string | null
          recipient_phone?: string | null
          refund_policy?: string | null
          revision_cost?: number | null
          revisions_included?: number | null
          scope_description?: string | null
          sent_at?: string | null
          sent_via?: string | null
          status?: string
          termination_notice_days?: number | null
          termination_terms?: string | null
          timeline_milestones?: string | null
          title?: string
          total_price?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_contracts_pipeline_item_id_fkey"
            columns: ["pipeline_item_id"]
            isOneToOne: false
            referencedRelation: "pipeline_items"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_invoices: {
        Row: {
          attached_images: string[] | null
          created_at: string
          currency: string
          description: string | null
          due_date: string | null
          id: string
          invoice_number: string
          line_items: Json
          owner_user_id: string
          paid_at: string | null
          pipeline_item_id: string
          recipient_email: string | null
          recipient_phone: string | null
          sent_at: string | null
          sent_via: string | null
          status: string
          subtotal: number
          tax_amount: number | null
          tax_rate: number | null
          title: string
          total: number
          updated_at: string
        }
        Insert: {
          attached_images?: string[] | null
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          id?: string
          invoice_number: string
          line_items?: Json
          owner_user_id: string
          paid_at?: string | null
          pipeline_item_id: string
          recipient_email?: string | null
          recipient_phone?: string | null
          sent_at?: string | null
          sent_via?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number | null
          tax_rate?: number | null
          title: string
          total?: number
          updated_at?: string
        }
        Update: {
          attached_images?: string[] | null
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          id?: string
          invoice_number?: string
          line_items?: Json
          owner_user_id?: string
          paid_at?: string | null
          pipeline_item_id?: string
          recipient_email?: string | null
          recipient_phone?: string | null
          sent_at?: string | null
          sent_via?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number | null
          tax_rate?: number | null
          title?: string
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_invoices_pipeline_item_id_fkey"
            columns: ["pipeline_item_id"]
            isOneToOne: false
            referencedRelation: "pipeline_items"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_media: {
        Row: {
          created_at: string
          id: string
          media_type: string
          media_url: string
          notes: string | null
          owner_user_id: string
          pipeline_item_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          media_type?: string
          media_url: string
          notes?: string | null
          owner_user_id: string
          pipeline_item_id: string
        }
        Update: {
          created_at?: string
          id?: string
          media_type?: string
          media_url?: string
          notes?: string | null
          owner_user_id?: string
          pipeline_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_media_pipeline_item_id_fkey"
            columns: ["pipeline_item_id"]
            isOneToOne: false
            referencedRelation: "pipeline_items"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_quotes: {
        Row: {
          amount: number
          created_at: string
          currency: string
          description: string | null
          id: string
          owner_user_id: string
          pipeline_item_id: string
          status: string
          title: string
          updated_at: string
          valid_until: string | null
        }
        Insert: {
          amount?: number
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          owner_user_id: string
          pipeline_item_id: string
          status?: string
          title: string
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          owner_user_id?: string
          pipeline_item_id?: string
          status?: string
          title?: string
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contact_quotes_pipeline_item_id_fkey"
            columns: ["pipeline_item_id"]
            isOneToOne: false
            referencedRelation: "pipeline_items"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_tasks: {
        Row: {
          archived_at: string | null
          completed_at: string | null
          created_at: string
          due_at: string | null
          id: string
          is_done: boolean
          owner_user_id: string
          pipeline_item_id: string
          title: string
        }
        Insert: {
          archived_at?: string | null
          completed_at?: string | null
          created_at?: string
          due_at?: string | null
          id?: string
          is_done?: boolean
          owner_user_id: string
          pipeline_item_id: string
          title: string
        }
        Update: {
          archived_at?: string | null
          completed_at?: string | null
          created_at?: string
          due_at?: string | null
          id?: string
          is_done?: boolean
          owner_user_id?: string
          pipeline_item_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_tasks_pipeline_item_id_fkey"
            columns: ["pipeline_item_id"]
            isOneToOne: false
            referencedRelation: "pipeline_items"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_timeline: {
        Row: {
          contact_id: string
          created_at: string
          data: Json | null
          id: string
          type: string
        }
        Insert: {
          contact_id: string
          created_at?: string
          data?: Json | null
          id?: string
          type: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          data?: Json | null
          id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_timeline_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          company: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          notes: string | null
          owner_user_id: string
          phone: string | null
          updated_at: string
        }
        Insert: {
          company?: string | null
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          notes?: string | null
          owner_user_id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          company?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          notes?: string | null
          owner_user_id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      content_genres: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      content_submissions: {
        Row: {
          cast_members: string[] | null
          content_type: Database["public"]["Enums"]["network_content_type"]
          cover_art_url: string | null
          created_at: string
          credits: Json | null
          description: string | null
          director: string | null
          external_video_url: string | null
          id: string
          network_id: string
          pitch_notes: string | null
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          runtime_minutes: number | null
          status: Database["public"]["Enums"]["submission_status"]
          submitter_id: string
          title: string
          trailer_url: string | null
          video_url: string | null
        }
        Insert: {
          cast_members?: string[] | null
          content_type: Database["public"]["Enums"]["network_content_type"]
          cover_art_url?: string | null
          created_at?: string
          credits?: Json | null
          description?: string | null
          director?: string | null
          external_video_url?: string | null
          id?: string
          network_id: string
          pitch_notes?: string | null
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          runtime_minutes?: number | null
          status?: Database["public"]["Enums"]["submission_status"]
          submitter_id: string
          title: string
          trailer_url?: string | null
          video_url?: string | null
        }
        Update: {
          cast_members?: string[] | null
          content_type?: Database["public"]["Enums"]["network_content_type"]
          cover_art_url?: string | null
          created_at?: string
          credits?: Json | null
          description?: string | null
          director?: string | null
          external_video_url?: string | null
          id?: string
          network_id?: string
          pitch_notes?: string | null
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          runtime_minutes?: number | null
          status?: Database["public"]["Enums"]["submission_status"]
          submitter_id?: string
          title?: string
          trailer_url?: string | null
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_submissions_network_id_fkey"
            columns: ["network_id"]
            isOneToOne: false
            referencedRelation: "networks"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          id: string
          is_muted: boolean | null
          joined_at: string
          last_read_at: string | null
          project_role_name: string | null
          role: Database["public"]["Enums"]["group_member_role"] | null
          user_id: string
        }
        Insert: {
          conversation_id: string
          id?: string
          is_muted?: boolean | null
          joined_at?: string
          last_read_at?: string | null
          project_role_name?: string | null
          role?: Database["public"]["Enums"]["group_member_role"] | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          id?: string
          is_muted?: boolean | null
          joined_at?: string
          last_read_at?: string | null
          project_role_name?: string | null
          role?: Database["public"]["Enums"]["group_member_role"] | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          avatar_url: string | null
          collective_topic: string | null
          cover_image_url: string | null
          created_at: string
          created_by: string
          description: string | null
          id: string
          is_client_chat: boolean
          is_community_hub: boolean | null
          join_requests_enabled: boolean | null
          max_members: number | null
          name: string | null
          parent_conversation_id: string | null
          project_id: string | null
          topic: string | null
          type: string
          updated_at: string
          visibility: Database["public"]["Enums"]["group_visibility"] | null
        }
        Insert: {
          avatar_url?: string | null
          collective_topic?: string | null
          cover_image_url?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          is_client_chat?: boolean
          is_community_hub?: boolean | null
          join_requests_enabled?: boolean | null
          max_members?: number | null
          name?: string | null
          parent_conversation_id?: string | null
          project_id?: string | null
          topic?: string | null
          type: string
          updated_at?: string
          visibility?: Database["public"]["Enums"]["group_visibility"] | null
        }
        Update: {
          avatar_url?: string | null
          collective_topic?: string | null
          cover_image_url?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          is_client_chat?: boolean
          is_community_hub?: boolean | null
          join_requests_enabled?: boolean | null
          max_members?: number | null
          name?: string | null
          parent_conversation_id?: string | null
          project_id?: string | null
          topic?: string | null
          type?: string
          updated_at?: string
          visibility?: Database["public"]["Enums"]["group_visibility"] | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      creative_roles: {
        Row: {
          category: string | null
          created_at: string | null
          id: string
          name: string
        }
        Insert: {
          category?: string | null
          created_at?: string | null
          id?: string
          name: string
        }
        Update: {
          category?: string | null
          created_at?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      creator_applications: {
        Row: {
          created_at: string
          email: string
          id: string
          message: string | null
          name: string
          portfolio_url: string | null
          status: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          message?: string | null
          name: string
          portfolio_url?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          message?: string | null
          name?: string
          portfolio_url?: string | null
          status?: string
        }
        Relationships: []
      }
      creator_roles: {
        Row: {
          created_at: string
          display_order: number
          id: string
          is_active: boolean
          role_type: Database["public"]["Enums"]["creator_role_type"]
          user_id: string
        }
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          role_type: Database["public"]["Enums"]["creator_role_type"]
          user_id: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          role_type?: Database["public"]["Enums"]["creator_role_type"]
          user_id?: string
        }
        Relationships: []
      }
      creator_verifications: {
        Row: {
          applied_at: string
          badge_label: string | null
          created_at: string
          id: string
          notes: string | null
          portfolio_urls: string[] | null
          reviewed_at: string | null
          reviewed_by: string | null
          social_links: Json | null
          status: string
          updated_at: string
          user_id: string
          verification_type: string
        }
        Insert: {
          applied_at?: string
          badge_label?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          portfolio_urls?: string[] | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          social_links?: Json | null
          status?: string
          updated_at?: string
          user_id: string
          verification_type?: string
        }
        Update: {
          applied_at?: string
          badge_label?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          portfolio_urls?: string[] | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          social_links?: Json | null
          status?: string
          updated_at?: string
          user_id?: string
          verification_type?: string
        }
        Relationships: []
      }
      credit_contributions: {
        Row: {
          amount_earned: number | null
          amount_requested: number
          contribution_type: string
          created_at: string
          description: string | null
          id: string
          reference_id: string | null
          reference_type: string | null
          status: string
          updated_at: string
          user_id: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          amount_earned?: number | null
          amount_requested: number
          contribution_type: string
          created_at?: string
          description?: string | null
          id?: string
          reference_id?: string | null
          reference_type?: string | null
          status?: string
          updated_at?: string
          user_id: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          amount_earned?: number | null
          amount_requested?: number
          contribution_type?: string
          created_at?: string
          description?: string | null
          id?: string
          reference_id?: string | null
          reference_type?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "credit_contributions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "credit_contributions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "credit_contributions_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "credit_contributions_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["user_id"]
          },
        ]
      }
      credit_earning_limits: {
        Row: {
          created_at: string
          daily_earned: number
          id: string
          last_daily_reset: string
          last_weekly_reset: string
          reputation_multiplier: number
          updated_at: string
          user_id: string
          weekly_earned: number
        }
        Insert: {
          created_at?: string
          daily_earned?: number
          id?: string
          last_daily_reset?: string
          last_weekly_reset?: string
          reputation_multiplier?: number
          updated_at?: string
          user_id: string
          weekly_earned?: number
        }
        Update: {
          created_at?: string
          daily_earned?: number
          id?: string
          last_daily_reset?: string
          last_weekly_reset?: string
          reputation_multiplier?: number
          updated_at?: string
          user_id?: string
          weekly_earned?: number
        }
        Relationships: [
          {
            foreignKeyName: "credit_earning_limits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "credit_earning_limits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles_public"
            referencedColumns: ["user_id"]
          },
        ]
      }
      credit_ledger: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          credit_type: string
          description: string
          earned_amount: number | null
          genesis_amount: number | null
          id: string
          reference_id: string | null
          reference_type: string | null
          type: string
          user_id: string
          verification_type: string | null
          verified_by: string | null
        }
        Insert: {
          amount: number
          balance_after: number
          created_at?: string
          credit_type?: string
          description: string
          earned_amount?: number | null
          genesis_amount?: number | null
          id?: string
          reference_id?: string | null
          reference_type?: string | null
          type: string
          user_id: string
          verification_type?: string | null
          verified_by?: string | null
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          credit_type?: string
          description?: string
          earned_amount?: number | null
          genesis_amount?: number | null
          id?: string
          reference_id?: string | null
          reference_type?: string | null
          type?: string
          user_id?: string
          verification_type?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "credit_ledger_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "credit_ledger_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["user_id"]
          },
        ]
      }
      dance_videos: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_choreography: boolean
          song_artist: string | null
          song_title: string | null
          style: string | null
          thumbnail_url: string | null
          title: string
          user_id: string
          video_url: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_choreography?: boolean
          song_artist?: string | null
          song_title?: string | null
          style?: string | null
          thumbnail_url?: string | null
          title: string
          user_id: string
          video_url: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_choreography?: boolean
          song_artist?: string | null
          song_title?: string | null
          style?: string | null
          thumbnail_url?: string | null
          title?: string
          user_id?: string
          video_url?: string
        }
        Relationships: []
      }
      dj_mixes: {
        Row: {
          audio_url: string | null
          cover_art_url: string | null
          created_at: string
          description: string | null
          duration_seconds: number | null
          genre: string | null
          id: string
          is_live: boolean
          recorded_at: string | null
          title: string
          user_id: string
        }
        Insert: {
          audio_url?: string | null
          cover_art_url?: string | null
          created_at?: string
          description?: string | null
          duration_seconds?: number | null
          genre?: string | null
          id?: string
          is_live?: boolean
          recorded_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          audio_url?: string | null
          cover_art_url?: string | null
          created_at?: string
          description?: string | null
          duration_seconds?: number | null
          genre?: string | null
          id?: string
          is_live?: boolean
          recorded_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      energy_transactions: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          description: string | null
          id: string
          source: string
          source_id: string | null
          transaction_type: string
          user_id: string
        }
        Insert: {
          amount: number
          balance_after: number
          created_at?: string
          description?: string | null
          id?: string
          source: string
          source_id?: string | null
          transaction_type: string
          user_id: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          description?: string | null
          id?: string
          source?: string
          source_id?: string | null
          transaction_type?: string
          user_id?: string
        }
        Relationships: []
      }
      escrow_holdings: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          milestone_id: string | null
          payee_id: string
          payer_id: string
          project_id: string
          released_at: string | null
          status: string
          stripe_payment_intent_id: string | null
          updated_at: string
        }
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          id?: string
          milestone_id?: string | null
          payee_id: string
          payer_id: string
          project_id: string
          released_at?: string | null
          status?: string
          stripe_payment_intent_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          milestone_id?: string | null
          payee_id?: string
          payer_id?: string
          project_id?: string
          released_at?: string | null
          status?: string
          stripe_payment_intent_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "escrow_holdings_milestone_id_fkey"
            columns: ["milestone_id"]
            isOneToOne: false
            referencedRelation: "project_milestones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escrow_holdings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      event_attendee_notes: {
        Row: {
          attendee_email: string | null
          attendee_user_id: string | null
          created_at: string
          host_user_id: string
          id: string
          note: string
          updated_at: string
        }
        Insert: {
          attendee_email?: string | null
          attendee_user_id?: string | null
          created_at?: string
          host_user_id: string
          id?: string
          note?: string
          updated_at?: string
        }
        Update: {
          attendee_email?: string | null
          attendee_user_id?: string | null
          created_at?: string
          host_user_id?: string
          id?: string
          note?: string
          updated_at?: string
        }
        Relationships: []
      }
      event_attendee_tags: {
        Row: {
          attendee_email: string | null
          attendee_user_id: string | null
          created_at: string
          host_user_id: string
          id: string
          tag: string
        }
        Insert: {
          attendee_email?: string | null
          attendee_user_id?: string | null
          created_at?: string
          host_user_id: string
          id?: string
          tag: string
        }
        Update: {
          attendee_email?: string | null
          attendee_user_id?: string | null
          created_at?: string
          host_user_id?: string
          id?: string
          tag?: string
        }
        Relationships: []
      }
      event_attendees: {
        Row: {
          attendee_email: string | null
          attendee_name: string | null
          attendee_phone: string | null
          attendee_social: string | null
          attendee_user_id: string | null
          created_at: string
          event_id: string
          id: string
          notes: string | null
          order_id: string | null
          qr_code: string
          reminder_enabled: boolean
          status: string
          ticket_number: string
          tier_id: string | null
          updated_at: string
        }
        Insert: {
          attendee_email?: string | null
          attendee_name?: string | null
          attendee_phone?: string | null
          attendee_social?: string | null
          attendee_user_id?: string | null
          created_at?: string
          event_id: string
          id?: string
          notes?: string | null
          order_id?: string | null
          qr_code?: string
          reminder_enabled?: boolean
          status?: string
          ticket_number?: string
          tier_id?: string | null
          updated_at?: string
        }
        Update: {
          attendee_email?: string | null
          attendee_name?: string | null
          attendee_phone?: string | null
          attendee_social?: string | null
          attendee_user_id?: string | null
          created_at?: string
          event_id?: string
          id?: string
          notes?: string | null
          order_id?: string | null
          qr_code?: string
          reminder_enabled?: boolean
          status?: string
          ticket_number?: string
          tier_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_attendees_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_attendees_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "ticket_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_attendees_tier_id_fkey"
            columns: ["tier_id"]
            isOneToOne: false
            referencedRelation: "ticket_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      event_auto_reminders: {
        Row: {
          created_at: string
          enabled_24h: boolean
          enabled_2h: boolean
          enabled_at_door: boolean
          event_id: string
          last_24h_sent_at: string | null
          last_2h_sent_at: string | null
          last_at_door_sent_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          enabled_24h?: boolean
          enabled_2h?: boolean
          enabled_at_door?: boolean
          event_id: string
          last_24h_sent_at?: string | null
          last_2h_sent_at?: string | null
          last_at_door_sent_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled_24h?: boolean
          enabled_2h?: boolean
          enabled_at_door?: boolean
          event_id?: string
          last_24h_sent_at?: string | null
          last_2h_sent_at?: string | null
          last_at_door_sent_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_auto_reminders_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_check_ins: {
        Row: {
          attendee_id: string
          checked_in_by: string | null
          created_at: string
          device_info: string | null
          event_id: string
          id: string
          method: string
          notes: string | null
        }
        Insert: {
          attendee_id: string
          checked_in_by?: string | null
          created_at?: string
          device_info?: string | null
          event_id: string
          id?: string
          method?: string
          notes?: string | null
        }
        Update: {
          attendee_id?: string
          checked_in_by?: string | null
          created_at?: string
          device_info?: string | null
          event_id?: string
          id?: string
          method?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_check_ins_attendee_id_fkey"
            columns: ["attendee_id"]
            isOneToOne: false
            referencedRelation: "event_attendees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_check_ins_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_email_branding: {
        Row: {
          brand_color: string | null
          connected_sender_provider: string | null
          created_at: string
          event_id: string
          from_name_override: string | null
          header_image_url: string | null
          organizer_name: string | null
          personal_note: string | null
          reply_to_email: string | null
          reply_to_verified_at: string | null
          signature: string | null
          updated_at: string
        }
        Insert: {
          brand_color?: string | null
          connected_sender_provider?: string | null
          created_at?: string
          event_id: string
          from_name_override?: string | null
          header_image_url?: string | null
          organizer_name?: string | null
          personal_note?: string | null
          reply_to_email?: string | null
          reply_to_verified_at?: string | null
          signature?: string | null
          updated_at?: string
        }
        Update: {
          brand_color?: string | null
          connected_sender_provider?: string | null
          created_at?: string
          event_id?: string
          from_name_override?: string | null
          header_image_url?: string | null
          organizer_name?: string | null
          personal_note?: string | null
          reply_to_email?: string | null
          reply_to_verified_at?: string | null
          signature?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_email_branding_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_flyers: {
        Row: {
          created_at: string
          event_id: string
          flyer_url: string
          format: string
          id: string
        }
        Insert: {
          created_at?: string
          event_id: string
          flyer_url: string
          format?: string
          id?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          flyer_url?: string
          format?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_flyers_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_moodboard_items: {
        Row: {
          body: string | null
          created_at: string
          created_by: string
          event_id: string
          file_name: string | null
          file_size: number | null
          file_type: string | null
          id: string
          link_url: string | null
          media_url: string | null
          mime_type: string | null
          sort_order: number
          start_time: string | null
          title: string | null
          type: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          created_by: string
          event_id: string
          file_name?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          link_url?: string | null
          media_url?: string | null
          mime_type?: string | null
          sort_order?: number
          start_time?: string | null
          title?: string | null
          type: string
        }
        Update: {
          body?: string | null
          created_at?: string
          created_by?: string
          event_id?: string
          file_name?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          link_url?: string | null
          media_url?: string | null
          mime_type?: string | null
          sort_order?: number
          start_time?: string | null
          title?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_moodboard_items_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_reminder_log: {
        Row: {
          event_id: string
          id: string
          message: string | null
          recipient_count: number
          recipient_email: string | null
          reminder_type: string
          sent_at: string
          sent_by: string | null
        }
        Insert: {
          event_id: string
          id?: string
          message?: string | null
          recipient_count?: number
          recipient_email?: string | null
          reminder_type: string
          sent_at?: string
          sent_by?: string | null
        }
        Update: {
          event_id?: string
          id?: string
          message?: string | null
          recipient_count?: number
          recipient_email?: string | null
          reminder_type?: string
          sent_at?: string
          sent_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_reminder_log_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvps: {
        Row: {
          campaign_id: string | null
          confirmation_sent_at: string | null
          created_at: string
          credits_spent: number | null
          event_id: string
          guest_email: string | null
          guest_name: string | null
          guest_phone: string | null
          id: string
          nearby_events_consent: boolean
          nearby_events_consent_at: string | null
          reminder_enabled: boolean | null
          status: string
          stripe_payment_id: string | null
          ticket_purchased: boolean | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          campaign_id?: string | null
          confirmation_sent_at?: string | null
          created_at?: string
          credits_spent?: number | null
          event_id: string
          guest_email?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          nearby_events_consent?: boolean
          nearby_events_consent_at?: string | null
          reminder_enabled?: boolean | null
          status?: string
          stripe_payment_id?: string | null
          ticket_purchased?: boolean | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          campaign_id?: string | null
          confirmation_sent_at?: string | null
          created_at?: string
          credits_spent?: number | null
          event_id?: string
          guest_email?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          nearby_events_consent?: boolean
          nearby_events_consent_at?: string | null
          reminder_enabled?: boolean | null
          status?: string
          stripe_payment_id?: string | null
          ticket_purchased?: boolean | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvps_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          address: string | null
          capacity: number | null
          city: string
          country: string | null
          created_at: string
          creator_id: string
          credits_price: number | null
          description: string | null
          end_date: string | null
          event_type: string
          external_url: string | null
          recurrence: string | null
          id: string
          image_url: string | null
          is_public: boolean | null
          organization_id: string | null
          project_id: string | null
          published_at: string | null
          requires_approval: boolean
          start_date: string
          state: string | null
          status: string | null
          slug: string | null
          ticket_price: number | null
          ticket_type: string
          timezone: string | null
          title: string
          updated_at: string
          venue: string | null
          video_url: string | null
          flyer_font: string | null
          page_theme: string
          hide_address: boolean
          absorb_fees: boolean
          allow_transfers: boolean
          password_protected: boolean
          features: string[]
          hide_host_notes: boolean
          waitlist_enabled: boolean
        }
        Insert: {
          address?: string | null
          capacity?: number | null
          city: string
          country?: string | null
          created_at?: string
          creator_id: string
          credits_price?: number | null
          description?: string | null
          end_date?: string | null
          event_type?: string
          external_url?: string | null
          recurrence?: string | null
          id?: string
          image_url?: string | null
          is_public?: boolean | null
          organization_id?: string | null
          project_id?: string | null
          published_at?: string | null
          requires_approval?: boolean
          start_date: string
          state?: string | null
          status?: string | null
          slug?: string | null
          ticket_price?: number | null
          ticket_type?: string
          timezone?: string | null
          title: string
          updated_at?: string
          venue?: string | null
          video_url?: string | null
          flyer_font?: string | null
          page_theme?: string
          hide_address?: boolean
          absorb_fees?: boolean
          allow_transfers?: boolean
          password_protected?: boolean
          features?: string[]
          hide_host_notes?: boolean
          waitlist_enabled?: boolean
        }
        Update: {
          address?: string | null
          capacity?: number | null
          city?: string
          country?: string | null
          created_at?: string
          creator_id?: string
          credits_price?: number | null
          description?: string | null
          end_date?: string | null
          event_type?: string
          external_url?: string | null
          recurrence?: string | null
          id?: string
          image_url?: string | null
          is_public?: boolean | null
          organization_id?: string | null
          project_id?: string | null
          published_at?: string | null
          requires_approval?: boolean
          start_date?: string
          state?: string | null
          status?: string | null
          slug?: string | null
          ticket_price?: number | null
          ticket_type?: string
          timezone?: string | null
          title?: string
          updated_at?: string
          venue?: string | null
          video_url?: string | null
          flyer_font?: string | null
          page_theme?: string
          hide_address?: boolean
          absorb_fees?: boolean
          allow_transfers?: boolean
          password_protected?: boolean
          features?: string[]
          hide_host_notes?: boolean
          waitlist_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      exclusive_access_rules: {
        Row: {
          amount_cents: number | null
          artist_user_id: string
          created_at: string
          description: string | null
          id: string
          interval: string | null
          is_active: boolean
          label: string | null
          metadata: Json | null
          rule_type: string
          sort_order: number
          track_id: string | null
          updated_at: string
        }
        Insert: {
          amount_cents?: number | null
          artist_user_id: string
          created_at?: string
          description?: string | null
          id?: string
          interval?: string | null
          is_active?: boolean
          label?: string | null
          metadata?: Json | null
          rule_type?: string
          sort_order?: number
          track_id?: string | null
          updated_at?: string
        }
        Update: {
          amount_cents?: number | null
          artist_user_id?: string
          created_at?: string
          description?: string | null
          id?: string
          interval?: string | null
          is_active?: boolean
          label?: string | null
          metadata?: Json | null
          rule_type?: string
          sort_order?: number
          track_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exclusive_access_rules_artist_user_id_fkey"
            columns: ["artist_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "exclusive_access_rules_artist_user_id_fkey"
            columns: ["artist_user_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "exclusive_access_rules_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "exclusive_tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      exclusive_track_purchases: {
        Row: {
          access_rule_id: string | null
          amount_cents: number
          buyer_user_id: string
          created_at: string
          id: string
          payment_status: string
          stripe_payment_intent_id: string | null
          stripe_session_id: string | null
          track_id: string
        }
        Insert: {
          access_rule_id?: string | null
          amount_cents?: number
          buyer_user_id: string
          created_at?: string
          id?: string
          payment_status?: string
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string | null
          track_id: string
        }
        Update: {
          access_rule_id?: string | null
          amount_cents?: number
          buyer_user_id?: string
          created_at?: string
          id?: string
          payment_status?: string
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string | null
          track_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exclusive_track_purchases_access_rule_id_fkey"
            columns: ["access_rule_id"]
            isOneToOne: false
            referencedRelation: "exclusive_access_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exclusive_track_purchases_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "exclusive_tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      exclusive_tracks: {
        Row: {
          access_type: string
          allow_downloads: boolean
          artist_name: string | null
          artist_user_id: string
          audio_file_path: string | null
          audio_file_url: string | null
          cover_image_url: string | null
          created_at: string
          description: string | null
          duration_seconds: number | null
          id: string
          is_published: boolean
          preview_clip_url: string | null
          preview_duration_seconds: number
          preview_start_seconds: number
          price_cents: number | null
          title: string
          updated_at: string
          visible_on_profile: boolean
        }
        Insert: {
          access_type?: string
          allow_downloads?: boolean
          artist_name?: string | null
          artist_user_id: string
          audio_file_path?: string | null
          audio_file_url?: string | null
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          duration_seconds?: number | null
          id?: string
          is_published?: boolean
          preview_clip_url?: string | null
          preview_duration_seconds?: number
          preview_start_seconds?: number
          price_cents?: number | null
          title: string
          updated_at?: string
          visible_on_profile?: boolean
        }
        Update: {
          access_type?: string
          allow_downloads?: boolean
          artist_name?: string | null
          artist_user_id?: string
          audio_file_path?: string | null
          audio_file_url?: string | null
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          duration_seconds?: number | null
          id?: string
          is_published?: boolean
          preview_clip_url?: string | null
          preview_duration_seconds?: number
          preview_start_seconds?: number
          price_cents?: number | null
          title?: string
          updated_at?: string
          visible_on_profile?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "exclusive_tracks_artist_user_id_fkey"
            columns: ["artist_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "exclusive_tracks_artist_user_id_fkey"
            columns: ["artist_user_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["user_id"]
          },
        ]
      }
      favorite_friends: {
        Row: {
          created_at: string
          friend_user_id: string
          id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          friend_user_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          friend_user_id?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      featured_creators: {
        Row: {
          cover_image_url: string | null
          created_at: string
          description: string | null
          display_order: number
          end_date: string | null
          feature_type: string
          id: string
          is_active: boolean
          start_date: string
          title: string | null
          user_id: string
        }
        Insert: {
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          end_date?: string | null
          feature_type?: string
          id?: string
          is_active?: boolean
          start_date?: string
          title?: string | null
          user_id: string
        }
        Update: {
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          end_date?: string | null
          feature_type?: string
          id?: string
          is_active?: boolean
          start_date?: string
          title?: string | null
          user_id?: string
        }
        Relationships: []
      }
      fund_distributions: {
        Row: {
          amount: number
          category: string
          created_at: string
          created_by: string
          description: string | null
          distributed_at: string
          id: string
          proof_url: string | null
          recipient_id: string | null
          recipient_name: string | null
          title: string
          updated_at: string
        }
        Insert: {
          amount: number
          category: string
          created_at?: string
          created_by: string
          description?: string | null
          distributed_at?: string
          id?: string
          proof_url?: string | null
          recipient_id?: string | null
          recipient_name?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string
          description?: string | null
          distributed_at?: string
          id?: string
          proof_url?: string | null
          recipient_id?: string | null
          recipient_name?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      group_expense_contributions: {
        Row: {
          amount_owed: number
          amount_paid: number
          created_at: string
          expense_id: string
          id: string
          paid_at: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_owed: number
          amount_paid?: number
          created_at?: string
          expense_id: string
          id?: string
          paid_at?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_owed?: number
          amount_paid?: number
          created_at?: string
          expense_id?: string
          id?: string
          paid_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_expense_contributions_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "group_expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      group_expenses: {
        Row: {
          conversation_id: string
          created_at: string
          created_by: string
          currency: string
          description: string | null
          id: string
          title: string
          total_amount: number
          updated_at: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          created_by: string
          currency?: string
          description?: string | null
          id?: string
          title: string
          total_amount: number
          updated_at?: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          created_by?: string
          currency?: string
          description?: string | null
          id?: string
          title?: string
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_expenses_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      group_itineraries: {
        Row: {
          conversation_id: string
          created_at: string
          created_by: string
          end_date: string
          id: string
          start_date: string
          title: string
          updated_at: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          created_by: string
          end_date: string
          id?: string
          start_date: string
          title: string
          updated_at?: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          created_by?: string
          end_date?: string
          id?: string
          start_date?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_itineraries_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          event_id: string
          guest_email: string
          id: string
          p256dh: string
          updated_at: string
          user_agent: string | null
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          event_id: string
          guest_email: string
          id?: string
          p256dh: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          event_id?: string
          guest_email?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guest_push_subscriptions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_role_applications: {
        Row: {
          created_at: string
          email: string
          id: string
          message: string | null
          name: string
          portfolio_link: string | null
          project_id: string
          role_id: string
          status: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          message?: string | null
          name: string
          portfolio_link?: string | null
          project_id: string
          role_id: string
          status?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          message?: string | null
          name?: string
          portfolio_link?: string | null
          project_id?: string
          role_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_role_applications_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_role_applications_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "project_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      home_preferences: {
        Row: {
          auto_reorder: boolean
          created_at: string
          id: string
          recent_visits: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          auto_reorder?: boolean
          created_at?: string
          id?: string
          recent_visits?: Json
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_reorder?: boolean
          created_at?: string
          id?: string
          recent_visits?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      home_usage: {
        Row: {
          click_count: number
          created_at: string
          id: string
          is_pinned: boolean
          item_id: string
          last_clicked_at: string
          updated_at: string
          user_id: string
        }
        Insert: {
          click_count?: number
          created_at?: string
          id?: string
          is_pinned?: boolean
          item_id: string
          last_clicked_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          click_count?: number
          created_at?: string
          id?: string
          is_pinned?: boolean
          item_id?: string
          last_clicked_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      host_calendar_feeds: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          last_accessed_at: string | null
          token: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          last_accessed_at?: string | null
          token?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          last_accessed_at?: string | null
          token?: string
          user_id?: string
        }
        Relationships: []
      }
      host_email_verifications: {
        Row: {
          code_hash: string
          created_at: string
          email: string
          expires_at: string
          id: string
          user_id: string
          verified_at: string | null
        }
        Insert: {
          code_hash: string
          created_at?: string
          email: string
          expires_at: string
          id?: string
          user_id: string
          verified_at?: string | null
        }
        Update: {
          code_hash?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          user_id?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      itinerary_items: {
        Row: {
          created_at: string
          created_by: string
          day_number: number
          description: string | null
          end_time: string | null
          id: string
          itinerary_id: string
          location: string | null
          start_time: string | null
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          day_number: number
          description?: string | null
          end_time?: string | null
          id?: string
          itinerary_id: string
          location?: string | null
          start_time?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          day_number?: number
          description?: string | null
          end_time?: string | null
          id?: string
          itinerary_id?: string
          location?: string | null
          start_time?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "itinerary_items_itinerary_id_fkey"
            columns: ["itinerary_id"]
            isOneToOne: false
            referencedRelation: "group_itineraries"
            referencedColumns: ["id"]
          },
        ]
      }
      listening_parties: {
        Row: {
          created_at: string
          ended_at: string | null
          expires_at: string
          host_id: string
          id: string
          kind: string
          section_id: string | null
          starts_at: string | null
          starts_tz: string | null
          conversation_id: string | null
          title: string
          track_ids: string[]
        }
        Insert: {
          created_at?: string
          ended_at?: string | null
          expires_at: string
          host_id: string
          id?: string
          kind: string
          section_id?: string | null
          starts_at?: string | null
          starts_tz?: string | null
          conversation_id?: string | null
          title: string
          track_ids: string[]
        }
        Update: {
          created_at?: string
          ended_at?: string | null
          expires_at?: string
          host_id?: string
          id?: string
          kind?: string
          section_id?: string | null
          starts_at?: string | null
          starts_tz?: string | null
          conversation_id?: string | null
          title?: string
          track_ids?: string[]
        }
        Relationships: []
      }
      listening_party_guests: {
        Row: {
          invite_notified_at: string | null
          invited_at: string
          party_id: string
          reminded_at: string | null
          user_id: string
        }
        Insert: {
          invite_notified_at?: string | null
          invited_at?: string
          party_id: string
          reminded_at?: string | null
          user_id: string
        }
        Update: {
          invite_notified_at?: string | null
          invited_at?: string
          party_id?: string
          reminded_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listening_party_guests_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "listening_parties"
            referencedColumns: ["id"]
          },
        ]
      }
      live_streams: {
        Row: {
          created_at: string
          description: string | null
          ended_at: string | null
          event_type: string | null
          external_url: string | null
          host_id: string
          host_seen_at: string | null
          id: string
          is_live: boolean | null
          is_virtual_event: boolean | null
          max_attendees: number | null
          mux_live_stream_id: string | null
          mux_playback_id: string | null
          parent_event_id: string | null
          playback_url: string | null
          replay_available: boolean | null
          replay_url: string | null
          requires_ticket: boolean | null
          rtmp_ingest_url: string | null
          rtmp_stream_key: string | null
          started_at: string | null
          stream_type: string
          thumbnail_focal_point: Json | null
          thumbnail_url: string | null
          ticket_price: number | null
          title: string
          total_tips: number | null
          viewer_count: number | null
        }
        Insert: {
          created_at?: string
          description?: string | null
          ended_at?: string | null
          event_type?: string | null
          external_url?: string | null
          host_id: string
          host_seen_at?: string | null
          id?: string
          is_live?: boolean | null
          is_virtual_event?: boolean | null
          max_attendees?: number | null
          mux_live_stream_id?: string | null
          mux_playback_id?: string | null
          parent_event_id?: string | null
          playback_url?: string | null
          replay_available?: boolean | null
          replay_url?: string | null
          requires_ticket?: boolean | null
          rtmp_ingest_url?: string | null
          rtmp_stream_key?: string | null
          started_at?: string | null
          stream_type: string
          thumbnail_focal_point?: Json | null
          thumbnail_url?: string | null
          ticket_price?: number | null
          title: string
          total_tips?: number | null
          viewer_count?: number | null
        }
        Update: {
          created_at?: string
          description?: string | null
          ended_at?: string | null
          event_type?: string | null
          external_url?: string | null
          host_id?: string
          host_seen_at?: string | null
          id?: string
          is_live?: boolean | null
          is_virtual_event?: boolean | null
          max_attendees?: number | null
          mux_live_stream_id?: string | null
          mux_playback_id?: string | null
          parent_event_id?: string | null
          playback_url?: string | null
          replay_available?: boolean | null
          replay_url?: string | null
          requires_ticket?: boolean | null
          rtmp_ingest_url?: string | null
          rtmp_stream_key?: string | null
          started_at?: string | null
          stream_type?: string
          thumbnail_focal_point?: Json | null
          thumbnail_url?: string | null
          ticket_price?: number | null
          title?: string
          total_tips?: number | null
          viewer_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "live_streams_parent_event_id_fkey"
            columns: ["parent_event_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_streams_parent_event_id_fkey"
            columns: ["parent_event_id"]
            isOneToOne: false
            referencedRelation: "live_streams_public"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_contributions: {
        Row: {
          allocated_to: Json | null
          amount: number
          created_at: string
          id: string
          membership_id: string | null
          period_end: string
          period_start: string
          stripe_invoice_id: string | null
          user_id: string
        }
        Insert: {
          allocated_to?: Json | null
          amount: number
          created_at?: string
          id?: string
          membership_id?: string | null
          period_end: string
          period_start: string
          stripe_invoice_id?: string | null
          user_id: string
        }
        Update: {
          allocated_to?: Json | null
          amount?: number
          created_at?: string
          id?: string
          membership_id?: string | null
          period_end?: string
          period_start?: string
          stripe_invoice_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_contributions_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          grant_eligible: boolean | null
          id: string
          lifetime_contribution: number | null
          monthly_amount: number | null
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          tier: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          grant_eligible?: boolean | null
          id?: string
          lifetime_contribution?: number | null
          monthly_amount?: number | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tier: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          grant_eligible?: boolean | null
          id?: string
          lifetime_contribution?: number | null
          monthly_amount?: number | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tier?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      menu_items: {
        Row: {
          category: string | null
          created_at: string
          description: string | null
          display_order: number
          id: string
          image_url: string | null
          is_available: boolean
          name: string
          price: number | null
          user_id: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          image_url?: string | null
          is_available?: boolean
          name: string
          price?: number | null
          user_id: string
        }
        Update: {
          category?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          image_url?: string | null
          is_available?: boolean
          name?: string
          price?: number | null
          user_id?: string
        }
        Relationships: []
      }
      message_reactions: {
        Row: {
          conversation_id: string
          created_at: string
          emoji: string
          id: string
          message_id: string
          user_id: string
        }
        Insert: {
          conversation_id?: string
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      message_read_receipts: {
        Row: {
          id: string
          message_id: string
          read_at: string
          user_id: string
        }
        Insert: {
          id?: string
          message_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          id?: string
          message_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_read_receipts_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          content: string | null
          conversation_id: string
          created_at: string
          deleted_at: string | null
          id: string
          media_type: string | null
          media_url: string | null
          media_urls: string[] | null
          reply_to_id: string | null
          sender_id: string
          shared_from_conversation_id: string | null
          shared_from_message_id: string | null
          shared_post_id: string | null
          shared_profile_id: string | null
          shared_story_id: string | null
          updated_at: string
        }
        Insert: {
          content?: string | null
          conversation_id: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          media_type?: string | null
          media_url?: string | null
          media_urls?: string[] | null
          reply_to_id?: string | null
          sender_id: string
          shared_from_conversation_id?: string | null
          shared_from_message_id?: string | null
          shared_post_id?: string | null
          shared_profile_id?: string | null
          shared_story_id?: string | null
          updated_at?: string
        }
        Update: {
          content?: string | null
          conversation_id?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          media_type?: string | null
          media_url?: string | null
          media_urls?: string[] | null
          reply_to_id?: string | null
          sender_id?: string
          shared_from_conversation_id?: string | null
          shared_from_message_id?: string | null
          shared_post_id?: string | null
          shared_profile_id?: string | null
          shared_story_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      music_page_prefs: {
        Row: {
          cover_overrides: Json
          featured_key: string | null
          look: string
          loose_order: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          cover_overrides?: Json
          featured_key?: string | null
          look?: string
          loose_order?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          cover_overrides?: Json
          featured_key?: string | null
          look?: string
          loose_order?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      music_profiles: {
        Row: {
          albums: Json | null
          apple_music_artist_id: string | null
          apple_music_artist_url: string | null
          artist_image_url: string | null
          created_at: string
          display_name: string | null
          genres: string[] | null
          id: string
          latest_release: Json | null
          platform_links: Json | null
          spotify_artist_id: string | null
          spotify_artist_url: string | null
          top_tracks: Json | null
          updated_at: string
          user_id: string
        }
        Insert: {
          albums?: Json | null
          apple_music_artist_id?: string | null
          apple_music_artist_url?: string | null
          artist_image_url?: string | null
          created_at?: string
          display_name?: string | null
          genres?: string[] | null
          id?: string
          latest_release?: Json | null
          platform_links?: Json | null
          spotify_artist_id?: string | null
          spotify_artist_url?: string | null
          top_tracks?: Json | null
          updated_at?: string
          user_id: string
        }
        Update: {
          albums?: Json | null
          apple_music_artist_id?: string | null
          apple_music_artist_url?: string | null
          artist_image_url?: string | null
          created_at?: string
          display_name?: string | null
          genres?: string[] | null
          id?: string
          latest_release?: Json | null
          platform_links?: Json | null
          spotify_artist_id?: string | null
          spotify_artist_url?: string | null
          top_tracks?: Json | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      music_saves: {
        Row: {
          added_to_profile: boolean
          created_at: string
          id: string
          track_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          added_to_profile?: boolean
          created_at?: string
          id?: string
          track_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          added_to_profile?: boolean
          created_at?: string
          id?: string
          track_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "music_saves_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "exclusive_tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      music_section_items: {
        Row: {
          created_at: string
          exclusive_track_id: string | null
          id: string
          item_key: string
          position: number
          section_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          exclusive_track_id?: string | null
          id?: string
          item_key: string
          position?: number
          section_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          exclusive_track_id?: string | null
          id?: string
          item_key?: string
          position?: number
          section_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "music_section_items_exclusive_track_id_fkey"
            columns: ["exclusive_track_id"]
            isOneToOne: false
            referencedRelation: "exclusive_tracks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "music_section_items_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "music_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      music_sections: {
        Row: {
          cover_url: string | null
          created_at: string
          id: string
          position: number
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          cover_url?: string | null
          created_at?: string
          id?: string
          position?: number
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cover_url?: string | null
          created_at?: string
          id?: string
          position?: number
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      network_content: {
        Row: {
          cast_members: string[] | null
          content_type: Database["public"]["Enums"]["network_content_type"]
          cover_art_url: string | null
          created_at: string
          creator_id: string
          credits: Json | null
          description: string | null
          director: string | null
          external_video_url: string | null
          genre_tags: string[] | null
          id: string
          is_featured: boolean | null
          is_published: boolean | null
          network_id: string
          release_date: string | null
          runtime_minutes: number | null
          title: string
          trailer_url: string | null
          updated_at: string
          video_url: string | null
          view_count: number | null
        }
        Insert: {
          cast_members?: string[] | null
          content_type: Database["public"]["Enums"]["network_content_type"]
          cover_art_url?: string | null
          created_at?: string
          creator_id: string
          credits?: Json | null
          description?: string | null
          director?: string | null
          external_video_url?: string | null
          genre_tags?: string[] | null
          id?: string
          is_featured?: boolean | null
          is_published?: boolean | null
          network_id: string
          release_date?: string | null
          runtime_minutes?: number | null
          title: string
          trailer_url?: string | null
          updated_at?: string
          video_url?: string | null
          view_count?: number | null
        }
        Update: {
          cast_members?: string[] | null
          content_type?: Database["public"]["Enums"]["network_content_type"]
          cover_art_url?: string | null
          created_at?: string
          creator_id?: string
          credits?: Json | null
          description?: string | null
          director?: string | null
          external_video_url?: string | null
          genre_tags?: string[] | null
          id?: string
          is_featured?: boolean | null
          is_published?: boolean | null
          network_id?: string
          release_date?: string | null
          runtime_minutes?: number | null
          title?: string
          trailer_url?: string | null
          updated_at?: string
          video_url?: string | null
          view_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "network_content_network_id_fkey"
            columns: ["network_id"]
            isOneToOne: false
            referencedRelation: "networks"
            referencedColumns: ["id"]
          },
        ]
      }
      network_subscriptions: {
        Row: {
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          network_id: string
          status: string
          stripe_subscription_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          network_id: string
          status?: string
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          network_id?: string
          status?: string
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "network_subscriptions_network_id_fkey"
            columns: ["network_id"]
            isOneToOne: false
            referencedRelation: "networks"
            referencedColumns: ["id"]
          },
        ]
      }
      networks: {
        Row: {
          banner_url: string | null
          created_at: string
          description: string | null
          genre: string | null
          id: string
          is_paid: boolean
          is_public: boolean
          logo_url: string | null
          name: string
          owner_id: string
          payout_enabled: boolean | null
          payout_method: string | null
          stripe_connect_account_id: string | null
          stripe_price_id: string | null
          stripe_product_id: string | null
          subscriber_count: number | null
          subscription_price: number | null
          total_views: number | null
          updated_at: string
        }
        Insert: {
          banner_url?: string | null
          created_at?: string
          description?: string | null
          genre?: string | null
          id?: string
          is_paid?: boolean
          is_public?: boolean
          logo_url?: string | null
          name: string
          owner_id: string
          payout_enabled?: boolean | null
          payout_method?: string | null
          stripe_connect_account_id?: string | null
          stripe_price_id?: string | null
          stripe_product_id?: string | null
          subscriber_count?: number | null
          subscription_price?: number | null
          total_views?: number | null
          updated_at?: string
        }
        Update: {
          banner_url?: string | null
          created_at?: string
          description?: string | null
          genre?: string | null
          id?: string
          is_paid?: boolean
          is_public?: boolean
          logo_url?: string | null
          name?: string
          owner_id?: string
          payout_enabled?: boolean | null
          payout_method?: string | null
          stripe_connect_account_id?: string | null
          stripe_price_id?: string | null
          stripe_product_id?: string | null
          subscriber_count?: number | null
          subscription_price?: number | null
          total_views?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      newsletter_signups: {
        Row: {
          created_at: string
          email: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      notification_campaigns: {
        Row: {
          audience_filter: Json | null
          body: string | null
          channels: string[] | null
          clicked_count: number
          created_at: string
          event_id: string | null
          host_user_id: string
          id: string
          name: string | null
          opened_count: number
          recipient_count: number
          rsvp_conversions: number
          sent_count: number
          title: string | null
          type: string
        }
        Insert: {
          audience_filter?: Json | null
          body?: string | null
          channels?: string[] | null
          clicked_count?: number
          created_at?: string
          event_id?: string | null
          host_user_id: string
          id?: string
          name?: string | null
          opened_count?: number
          recipient_count?: number
          rsvp_conversions?: number
          sent_count?: number
          title?: string | null
          type: string
        }
        Update: {
          audience_filter?: Json | null
          body?: string | null
          channels?: string[] | null
          clicked_count?: number
          created_at?: string
          event_id?: string | null
          host_user_id?: string
          id?: string
          name?: string | null
          opened_count?: number
          recipient_count?: number
          rsvp_conversions?: number
          sent_count?: number
          title?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_campaigns_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_logs: {
        Row: {
          campaign_id: string | null
          channel: string
          clicked_at: string | null
          created_at: string
          error_message: string | null
          event_id: string | null
          host_user_id: string
          id: string
          metadata: Json | null
          opened_at: string | null
          recipient_email: string | null
          recipient_phone: string | null
          sent_at: string | null
          status: string
          track_token: string | null
          type: string
          user_id: string | null
        }
        Insert: {
          campaign_id?: string | null
          channel: string
          track_token?: string | null
          clicked_at?: string | null
          created_at?: string
          error_message?: string | null
          event_id?: string | null
          host_user_id: string
          id?: string
          metadata?: Json | null
          opened_at?: string | null
          recipient_email?: string | null
          recipient_phone?: string | null
          sent_at?: string | null
          status?: string
          type: string
          user_id?: string | null
        }
        Update: {
          campaign_id?: string | null
          channel?: string
          clicked_at?: string | null
          created_at?: string
          error_message?: string | null
          event_id?: string | null
          host_user_id?: string
          id?: string
          metadata?: Json | null
          opened_at?: string | null
          recipient_email?: string | null
          recipient_phone?: string | null
          sent_at?: string | null
          status?: string
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_logs_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "notification_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_logs_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          admin_enabled: boolean | null
          new_member_applications_push_enabled: boolean
          application_updates_enabled: boolean | null
          comments_enabled: boolean | null
          created_at: string
          email_enabled: boolean | null
          event_reminders_enabled: boolean | null
          follows_enabled: boolean | null
          id: string
          likes_enabled: boolean | null
          live_streams_enabled: boolean | null
          messages_enabled: boolean | null
          new_events_enabled: boolean | null
          new_gigs_enabled: boolean | null
          new_projects_enabled: boolean | null
          project_invites_enabled: boolean | null
          push_enabled: boolean | null
          sms_enabled: boolean | null
          updated_at: string
          user_id: string
        }
        Insert: {
          admin_enabled?: boolean | null
          new_member_applications_push_enabled?: boolean
          application_updates_enabled?: boolean | null
          comments_enabled?: boolean | null
          created_at?: string
          email_enabled?: boolean | null
          event_reminders_enabled?: boolean | null
          follows_enabled?: boolean | null
          id?: string
          likes_enabled?: boolean | null
          live_streams_enabled?: boolean | null
          messages_enabled?: boolean | null
          new_events_enabled?: boolean | null
          new_gigs_enabled?: boolean | null
          new_projects_enabled?: boolean | null
          project_invites_enabled?: boolean | null
          push_enabled?: boolean | null
          sms_enabled?: boolean | null
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_enabled?: boolean | null
          new_member_applications_push_enabled?: boolean
          application_updates_enabled?: boolean | null
          comments_enabled?: boolean | null
          created_at?: string
          email_enabled?: boolean | null
          event_reminders_enabled?: boolean | null
          follows_enabled?: boolean | null
          id?: string
          likes_enabled?: boolean | null
          live_streams_enabled?: boolean | null
          messages_enabled?: boolean | null
          new_events_enabled?: boolean | null
          new_gigs_enabled?: boolean | null
          new_projects_enabled?: boolean | null
          project_invites_enabled?: boolean | null
          push_enabled?: boolean | null
          sms_enabled?: boolean | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          data: Json | null
          id: string
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          data?: Json | null
          id?: string
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          data?: Json | null
          id?: string
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      nuance_interest: {
        Row: {
          created_at: string
          email: string
          id: string
          item: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          item: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          item?: string
        }
        Relationships: []
      }
      organization_members: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          role: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          description: string | null
          id: string
          logo_url: string | null
          name: string
          owner_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          logo_url?: string | null
          name: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          logo_url?: string | null
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      partner_applications: {
        Row: {
          address: string | null
          business_name: string
          category: string
          city: string
          contact_email: string
          contact_phone: string | null
          contribution: string
          country: string
          created_at: string
          description: string
          id: string
          member_benefits: string
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          state: string | null
          status: string
          updated_at: string
          user_id: string
          website_url: string | null
        }
        Insert: {
          address?: string | null
          business_name: string
          category: string
          city: string
          contact_email: string
          contact_phone?: string | null
          contribution: string
          country: string
          created_at?: string
          description: string
          id?: string
          member_benefits: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          state?: string | null
          status?: string
          updated_at?: string
          user_id: string
          website_url?: string | null
        }
        Update: {
          address?: string | null
          business_name?: string
          category?: string
          city?: string
          contact_email?: string
          contact_phone?: string | null
          contribution?: string
          country?: string
          created_at?: string
          description?: string
          id?: string
          member_benefits?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          state?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          website_url?: string | null
        }
        Relationships: []
      }
      partners: {
        Row: {
          address: string | null
          category: Database["public"]["Enums"]["partner_category"]
          city: string | null
          contact_email: string | null
          contact_phone: string | null
          country: string | null
          cover_image_url: string | null
          created_at: string
          description: string | null
          display_order: number
          id: string
          is_active: boolean
          is_verified: boolean
          latitude: number | null
          logo_url: string | null
          longitude: number | null
          member_benefits: string | null
          name: string
          owner_user_id: string | null
          state: string | null
          terms: string | null
          updated_at: string
          website_url: string | null
        }
        Insert: {
          address?: string | null
          category: Database["public"]["Enums"]["partner_category"]
          city?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          country?: string | null
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          is_verified?: boolean
          latitude?: number | null
          logo_url?: string | null
          longitude?: number | null
          member_benefits?: string | null
          name: string
          owner_user_id?: string | null
          state?: string | null
          terms?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          address?: string | null
          category?: Database["public"]["Enums"]["partner_category"]
          city?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          country?: string | null
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          is_verified?: boolean
          latitude?: number | null
          logo_url?: string | null
          longitude?: number | null
          member_benefits?: string | null
          name?: string
          owner_user_id?: string | null
          state?: string | null
          terms?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Relationships: []
      }
      passions: {
        Row: {
          category: string | null
          created_at: string | null
          id: string
          name: string
        }
        Insert: {
          category?: string | null
          created_at?: string | null
          id?: string
          name: string
        }
        Update: {
          category?: string | null
          created_at?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      payout_methods: {
        Row: {
          brand: string | null
          created_at: string
          id: string
          is_default: boolean
          last_four: string | null
          metadata: Json | null
          stripe_bank_account_id: string | null
          stripe_payment_method_id: string | null
          type: string
          user_id: string
        }
        Insert: {
          brand?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          last_four?: string | null
          metadata?: Json | null
          stripe_bank_account_id?: string | null
          stripe_payment_method_id?: string | null
          type: string
          user_id: string
        }
        Update: {
          brand?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          last_four?: string | null
          metadata?: Json | null
          stripe_bank_account_id?: string | null
          stripe_payment_method_id?: string | null
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      payouts: {
        Row: {
          amount: number
          completed_at: string | null
          created_at: string
          currency: string
          error_message: string | null
          id: string
          payout_method_id: string | null
          project_id: string | null
          role_id: string | null
          status: string
          stripe_payout_id: string | null
          stripe_transfer_id: string | null
          user_id: string
        }
        Insert: {
          amount: number
          completed_at?: string | null
          created_at?: string
          currency?: string
          error_message?: string | null
          id?: string
          payout_method_id?: string | null
          project_id?: string | null
          role_id?: string | null
          status?: string
          stripe_payout_id?: string | null
          stripe_transfer_id?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          completed_at?: string | null
          created_at?: string
          currency?: string
          error_message?: string | null
          id?: string
          payout_method_id?: string | null
          project_id?: string | null
          role_id?: string | null
          status?: string
          stripe_payout_id?: string | null
          stripe_transfer_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payouts_payout_method_id_fkey"
            columns: ["payout_method_id"]
            isOneToOne: false
            referencedRelation: "payout_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payouts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_calendar_items: {
        Row: {
          all_day: boolean | null
          color: string | null
          created_at: string
          description: string | null
          end_date: string | null
          id: string
          location: string | null
          reminder_minutes: number | null
          start_date: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          all_day?: boolean | null
          color?: string | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          location?: string | null
          reminder_minutes?: number | null
          start_date: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          all_day?: boolean | null
          color?: string | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          location?: string | null
          reminder_minutes?: number | null
          start_date?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pipeline_events: {
        Row: {
          created_at: string
          data: Json
          id: string
          item_id: string
          owner_user_id: string
          type: string
        }
        Insert: {
          created_at?: string
          data?: Json
          id?: string
          item_id: string
          owner_user_id: string
          type: string
        }
        Update: {
          created_at?: string
          data?: Json
          id?: string
          item_id?: string
          owner_user_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_events_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "pipeline_items"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_items: {
        Row: {
          avatar_url: string | null
          company: string | null
          created_at: string
          email: string | null
          id: string
          instagram_url: string | null
          linked_user_id: string | null
          linkedin_url: string | null
          name: string
          notes: string | null
          owner_user_id: string
          phone: string | null
          priority: string | null
          role: string | null
          sort_order: number
          stage_id: string
          status: string | null
          tags: string[] | null
          tiktok_url: string | null
          twitter_url: string | null
          updated_at: string
          website_url: string | null
        }
        Insert: {
          avatar_url?: string | null
          company?: string | null
          created_at?: string
          email?: string | null
          id?: string
          instagram_url?: string | null
          linked_user_id?: string | null
          linkedin_url?: string | null
          name: string
          notes?: string | null
          owner_user_id: string
          phone?: string | null
          priority?: string | null
          role?: string | null
          sort_order?: number
          stage_id: string
          status?: string | null
          tags?: string[] | null
          tiktok_url?: string | null
          twitter_url?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          avatar_url?: string | null
          company?: string | null
          created_at?: string
          email?: string | null
          id?: string
          instagram_url?: string | null
          linked_user_id?: string | null
          linkedin_url?: string | null
          name?: string
          notes?: string | null
          owner_user_id?: string
          phone?: string | null
          priority?: string | null
          role?: string | null
          sort_order?: number
          stage_id?: string
          status?: string | null
          tags?: string[] | null
          tiktok_url?: string | null
          twitter_url?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_items_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_stages: {
        Row: {
          color: string | null
          created_at: string
          id: string
          name: string
          owner_user_id: string
          pipeline_id: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          color?: string | null
          created_at?: string
          id?: string
          name: string
          owner_user_id: string
          pipeline_id?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          id?: string
          name?: string
          owner_user_id?: string
          pipeline_id?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_stages_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
        ]
      }
      pipelines: {
        Row: {
          color: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          owner_user_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          color?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
          owner_user_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          owner_user_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      platform_reviews: {
        Row: {
          content: string
          created_at: string
          id: string
          is_approved: boolean
          is_featured: boolean
          rating: number
          updated_at: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          is_approved?: boolean
          is_featured?: boolean
          rating: number
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          is_approved?: boolean
          is_featured?: boolean
          rating?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_treasury: {
        Row: {
          amount: number
          created_at: string
          credits_amount: number
          description: string | null
          id: string
          source_id: string
          source_type: string
        }
        Insert: {
          amount?: number
          created_at?: string
          credits_amount?: number
          description?: string | null
          id?: string
          source_id: string
          source_type: string
        }
        Update: {
          amount?: number
          created_at?: string
          credits_amount?: number
          description?: string | null
          id?: string
          source_id?: string
          source_type?: string
        }
        Relationships: []
      }
      portfolio_folders: {
        Row: {
          cover_image_url: string | null
          created_at: string
          description: string | null
          display_order: number | null
          id: string
          is_featured: boolean | null
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          display_order?: number | null
          id?: string
          is_featured?: boolean | null
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          display_order?: number | null
          id?: string
          is_featured?: boolean | null
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      portfolio_items: {
        Row: {
          created_at: string
          description: string | null
          display_order: number
          external_url: string | null
          folder_id: string | null
          id: string
          media_type: string
          media_url: string
          tags: string[] | null
          thumbnail_url: string | null
          title: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          display_order?: number
          external_url?: string | null
          folder_id?: string | null
          id?: string
          media_type?: string
          media_url: string
          tags?: string[] | null
          thumbnail_url?: string | null
          title?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          display_order?: number
          external_url?: string | null
          folder_id?: string | null
          id?: string
          media_type?: string
          media_url?: string
          tags?: string[] | null
          thumbnail_url?: string | null
          title?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "portfolio_items_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "portfolio_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      post_comments: {
        Row: {
          content: string
          created_at: string
          id: string
          parent_id: string | null
          post_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          parent_id?: string | null
          post_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          parent_id?: string | null
          post_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "post_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_likes: {
        Row: {
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          post_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_reactions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_views: {
        Row: {
          created_at: string
          post_id: string
          viewed_on: string
          viewer_id: string
        }
        Insert: {
          created_at?: string
          post_id: string
          viewed_on: string
          viewer_id: string
        }
        Update: {
          created_at?: string
          post_id?: string
          viewed_on?: string
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_views_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      creative_trip_board: {
        Row: {
          at_time: string | null
          created_at: string
          created_by: string | null
          day: string | null
          detail: string
          done: boolean
          id: string
          image_url: string | null
          kind: string
          title: string
          trip_id: string
        }
        Insert: {
          at_time?: string | null
          created_at?: string
          created_by?: string | null
          day?: string | null
          detail?: string
          done?: boolean
          id?: string
          image_url?: string | null
          kind: string
          title: string
          trip_id: string
        }
        Update: {
          at_time?: string | null
          created_at?: string
          created_by?: string | null
          day?: string | null
          detail?: string
          done?: boolean
          id?: string
          image_url?: string | null
          kind?: string
          title?: string
          trip_id?: string
        }
        Relationships: []
      }
      post_drafts: {
        Row: {
          content: string | null
          created_at: string
          id: string
          media_type: string
          media_url: string | null
          post_type: string
          thumbnail_url: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          content?: string | null
          created_at?: string
          id?: string
          media_type?: string
          media_url?: string | null
          post_type?: string
          thumbnail_url?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          content?: string | null
          created_at?: string
          id?: string
          media_type?: string
          media_url?: string | null
          post_type?: string
          thumbnail_url?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      posts: {
        Row: {
          alt_text: string | null
          collaborators: string[] | null
          comments_enabled: boolean | null
          content: string | null
          created_at: string
          embed_hash: string | null
          embed_provider: string | null
          embed_thumbnail_url: string | null
          embed_title: string | null
          embed_video_id: string | null
          folder_id: string | null
          id: string
          location: string | null
          media_items: Json | null
          media_type: string | null
          media_url: string | null
          post_type: string
          thumbnail_url: string | null
          user_id: string
        }
        Insert: {
          alt_text?: string | null
          collaborators?: string[] | null
          comments_enabled?: boolean | null
          content?: string | null
          created_at?: string
          embed_hash?: string | null
          embed_provider?: string | null
          embed_thumbnail_url?: string | null
          embed_title?: string | null
          embed_video_id?: string | null
          folder_id?: string | null
          id?: string
          location?: string | null
          media_items?: Json | null
          media_type?: string | null
          media_url?: string | null
          post_type?: string
          thumbnail_url?: string | null
          user_id: string
        }
        Update: {
          alt_text?: string | null
          collaborators?: string[] | null
          comments_enabled?: boolean | null
          content?: string | null
          created_at?: string
          embed_hash?: string | null
          embed_provider?: string | null
          embed_thumbnail_url?: string | null
          embed_title?: string | null
          embed_video_id?: string | null
          folder_id?: string | null
          id?: string
          location?: string | null
          media_items?: Json | null
          media_type?: string | null
          media_url?: string | null
          post_type?: string
          thumbnail_url?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "posts_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "portfolio_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_customizations: {
        Row: {
          accent_color_override: string | null
          background_blur: number | null
          background_opacity: number | null
          background_type: string | null
          background_value: string | null
          created_at: string
          custom_font: string | null
          effect_grain: boolean | null
          effect_holographic: boolean | null
          effect_motion_gradient: boolean | null
          effect_neon_glow: boolean | null
          effect_scanlines: boolean | null
          id: string
          music_visualizer_enabled: boolean | null
          overlay_opacity: number | null
          overlay_tint: string | null
          profile_layout: Json | null
          profile_music_album_art_url: string | null
          profile_music_album_name: string | null
          profile_music_artist: string | null
          profile_music_enabled: boolean | null
          profile_music_external_id: string | null
          profile_music_preview_url: string | null
          profile_music_source: string | null
          profile_music_title: string | null
          profile_music_url: string | null
          profile_music_volume: number | null
          section_order: string[] | null
          show_top_friends: boolean | null
          theme_accent_color: string | null
          theme_preset: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          accent_color_override?: string | null
          background_blur?: number | null
          background_opacity?: number | null
          background_type?: string | null
          background_value?: string | null
          created_at?: string
          custom_font?: string | null
          effect_grain?: boolean | null
          effect_holographic?: boolean | null
          effect_motion_gradient?: boolean | null
          effect_neon_glow?: boolean | null
          effect_scanlines?: boolean | null
          id?: string
          music_visualizer_enabled?: boolean | null
          overlay_opacity?: number | null
          overlay_tint?: string | null
          profile_layout?: Json | null
          profile_music_album_art_url?: string | null
          profile_music_album_name?: string | null
          profile_music_artist?: string | null
          profile_music_enabled?: boolean | null
          profile_music_external_id?: string | null
          profile_music_preview_url?: string | null
          profile_music_source?: string | null
          profile_music_title?: string | null
          profile_music_url?: string | null
          profile_music_volume?: number | null
          section_order?: string[] | null
          show_top_friends?: boolean | null
          theme_accent_color?: string | null
          theme_preset?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          accent_color_override?: string | null
          background_blur?: number | null
          background_opacity?: number | null
          background_type?: string | null
          background_value?: string | null
          created_at?: string
          custom_font?: string | null
          effect_grain?: boolean | null
          effect_holographic?: boolean | null
          effect_motion_gradient?: boolean | null
          effect_neon_glow?: boolean | null
          effect_scanlines?: boolean | null
          id?: string
          music_visualizer_enabled?: boolean | null
          overlay_opacity?: number | null
          overlay_tint?: string | null
          profile_layout?: Json | null
          profile_music_album_art_url?: string | null
          profile_music_album_name?: string | null
          profile_music_artist?: string | null
          profile_music_enabled?: boolean | null
          profile_music_external_id?: string | null
          profile_music_preview_url?: string | null
          profile_music_source?: string | null
          profile_music_title?: string | null
          profile_music_url?: string | null
          profile_music_volume?: number | null
          section_order?: string[] | null
          show_top_friends?: boolean | null
          theme_accent_color?: string | null
          theme_preset?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          access_level: Database["public"]["Enums"]["access_level"] | null
          access_status: string | null
          avatar_url: string | null
          bio: string | null
          birth_year: number | null
          city: string | null
          city_display: string | null
          city_key: string | null
          created_at: string | null
          display_name: string | null
          founding: boolean
          gender: string | null
          signup_src: string | null
          signup_ref: string | null
          id: string
          interests: string[] | null
          is_suspended: boolean | null
          deleted_at: string | null
          last_active_at: string | null
          mindset_level: number | null
          onboarding_completed: boolean | null
          onboarding_level: number | null
          onboarding_score: number | null
          passion_seriousness: number | null
          payout_enabled: boolean | null
          phone: string | null
          region_country: string | null
          region_state: string | null
          social_links: Json | null
          stripe_connect_account_id: string | null
          suspended_at: string | null
          signup_attribution: Json | null
          suspension_reason: string | null
          updated_at: string | null
          user_id: string
          username: string | null
          birthday_month: number | null
          birthday_day: number | null
          show_birthday: boolean
          member_of: string | null
          passion_title: string | null
        }
        Insert: {
          access_level?: Database["public"]["Enums"]["access_level"] | null
          access_status?: string | null
          avatar_url?: string | null
          bio?: string | null
          birth_year?: number | null
          city?: string | null
          city_display?: string | null
          city_key?: string | null
          created_at?: string | null
          display_name?: string | null
          founding?: boolean
          gender?: string | null
          id?: string
          interests?: string[] | null
          is_suspended?: boolean | null
          last_active_at?: string | null
          mindset_level?: number | null
          onboarding_completed?: boolean | null
          onboarding_level?: number | null
          onboarding_score?: number | null
          passion_seriousness?: number | null
          payout_enabled?: boolean | null
          phone?: string | null
          region_country?: string | null
          region_state?: string | null
          signup_attribution?: Json | null
          signup_ref?: string | null
          signup_src?: string | null
          social_links?: Json | null
          stripe_connect_account_id?: string | null
          suspended_at?: string | null
          suspension_reason?: string | null
          updated_at?: string | null
          user_id: string
          username?: string | null
          birthday_month?: number | null
          birthday_day?: number | null
          show_birthday?: boolean
          member_of?: string | null
          passion_title?: string | null
        }
        Update: {
          access_level?: Database["public"]["Enums"]["access_level"] | null
          access_status?: string | null
          avatar_url?: string | null
          bio?: string | null
          birth_year?: number | null
          city?: string | null
          city_display?: string | null
          city_key?: string | null
          created_at?: string | null
          display_name?: string | null
          gender?: string | null
          id?: string
          interests?: string[] | null
          is_suspended?: boolean | null
          last_active_at?: string | null
          mindset_level?: number | null
          onboarding_completed?: boolean | null
          onboarding_level?: number | null
          onboarding_score?: number | null
          passion_seriousness?: number | null
          payout_enabled?: boolean | null
          phone?: string | null
          region_country?: string | null
          region_state?: string | null
          signup_attribution?: Json | null
          signup_ref?: string | null
          signup_src?: string | null
          social_links?: Json | null
          stripe_connect_account_id?: string | null
          suspended_at?: string | null
          suspension_reason?: string | null
          updated_at?: string | null
          user_id?: string
          founding?: boolean
          username?: string | null
          birthday_month?: number | null
          birthday_day?: number | null
          show_birthday?: boolean
          member_of?: string | null
          passion_title?: string | null
        }
        Relationships: []
      }
      project_applications: {
        Row: {
          applicant_id: string
          created_at: string
          id: string
          message: string | null
          project_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          role_id: string
          status: string
        }
        Insert: {
          applicant_id: string
          created_at?: string
          id?: string
          message?: string | null
          project_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          role_id: string
          status?: string
        }
        Update: {
          applicant_id?: string
          created_at?: string
          id?: string
          message?: string | null
          project_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          role_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_applications_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_applications_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "project_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_attachments: {
        Row: {
          created_at: string
          file_name: string
          file_size: number | null
          file_type: string
          file_url: string
          id: string
          project_id: string
          uploaded_by: string
        }
        Insert: {
          created_at?: string
          file_name: string
          file_size?: number | null
          file_type?: string
          file_url: string
          id?: string
          project_id: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_name?: string
          file_size?: number | null
          file_type?: string
          file_url?: string
          id?: string
          project_id?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_attachments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_call_sheets: {
        Row: {
          created_at: string
          created_by: string
          general_location: string | null
          general_notes: string | null
          id: string
          project_id: string
          role_entries: Json
          shoot_date: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          general_location?: string | null
          general_notes?: string | null
          id?: string
          project_id: string
          role_entries?: Json
          shoot_date: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          general_location?: string | null
          general_notes?: string | null
          id?: string
          project_id?: string
          role_entries?: Json
          shoot_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_call_sheets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_checklist_items: {
        Row: {
          assigned_user_id: string | null
          category: string
          created_at: string
          created_by: string
          id: string
          name: string
          notes: string | null
          project_id: string
          status: string
          updated_at: string
        }
        Insert: {
          assigned_user_id?: string | null
          category: string
          created_at?: string
          created_by: string
          id?: string
          name: string
          notes?: string | null
          project_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          assigned_user_id?: string | null
          category?: string
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          notes?: string | null
          project_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_checklist_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_clients: {
        Row: {
          client_email: string | null
          client_name: string | null
          client_token: string | null
          client_user_id: string | null
          created_at: string
          id: string
          invited_by: string
          project_id: string
          status: string
          updated_at: string
        }
        Insert: {
          client_email?: string | null
          client_name?: string | null
          client_token?: string | null
          client_user_id?: string | null
          created_at?: string
          id?: string
          invited_by: string
          project_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          client_email?: string | null
          client_name?: string | null
          client_token?: string | null
          client_user_id?: string | null
          created_at?: string
          id?: string
          invited_by?: string
          project_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_clients_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_item_suggestions: {
        Row: {
          category: string
          created_at: string
          id: string
          name: string
          notes: string | null
          project_id: string
          reviewed_by: string | null
          status: string
          suggested_by: string
        }
        Insert: {
          category: string
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          project_id: string
          reviewed_by?: string | null
          status?: string
          suggested_by: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          project_id?: string
          reviewed_by?: string | null
          status?: string
          suggested_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_item_suggestions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_milestones: {
        Row: {
          amount: number
          approved_at: string | null
          approved_by: string | null
          created_at: string
          currency: string
          description: string | null
          due_date: string | null
          id: string
          paid_at: string | null
          phase: string | null
          project_id: string
          role_id: string | null
          status: string
          stripe_payment_intent_id: string | null
          submitted_at: string | null
          title: string
          updated_at: string
        }
        Insert: {
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          id?: string
          paid_at?: string | null
          phase?: string | null
          project_id: string
          role_id?: string | null
          status?: string
          stripe_payment_intent_id?: string | null
          submitted_at?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          id?: string
          paid_at?: string | null
          phase?: string | null
          project_id?: string
          role_id?: string | null
          status?: string
          stripe_payment_intent_id?: string | null
          submitted_at?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_milestones_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_milestones_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "project_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_roles: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_locked: boolean
          credit_amount: number
          payout_amount: number
          project_id: string
          role_name: string
          slots_available: number
          slots_filled: number
        }
        Insert: {
          created_at?: string
          credit_amount?: number
          description?: string | null
          id?: string
          is_locked?: boolean
          payout_amount?: number
          project_id: string
          role_name: string
          slots_available?: number
          slots_filled?: number
        }
        Update: {
          created_at?: string
          credit_amount?: number
          description?: string | null
          id?: string
          is_locked?: boolean
          payout_amount?: number
          project_id?: string
          role_name?: string
          slots_available?: number
          slots_filled?: number
        }
        Relationships: [
          {
            foreignKeyName: "project_roles_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_updates: {
        Row: {
          author_id: string
          content: string
          created_at: string
          id: string
          project_id: string
        }
        Insert: {
          author_id: string
          content: string
          created_at?: string
          id?: string
          project_id: string
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_updates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          allow_custom_roles: boolean
          budget_range: string | null
          client_chat_in_production: boolean
          cover_image_url: string | null
          created_at: string
          creator_id: string
          currency: string
          deliverables: Json | null
          description: string | null
          equipment_needed: string | null
          expected_outcome: string | null
          hide_from_calendar: boolean
          id: string
          is_moodboard_public: boolean
          is_private: boolean
          listing_type: string
          location_secured: boolean
          progress_percent: number
          props_needed: string | null
          sponsorship_needed: boolean
          status: string
          timeline_end: string | null
          timeline_start: string | null
          title: string
          total_budget: number
          updated_at: string
          vendors_needed: boolean
          venue: string | null
        }
        Insert: {
          allow_custom_roles?: boolean
          budget_range?: string | null
          client_chat_in_production?: boolean
          cover_image_url?: string | null
          created_at?: string
          creator_id: string
          currency?: string
          deliverables?: Json | null
          description?: string | null
          equipment_needed?: string | null
          expected_outcome?: string | null
          hide_from_calendar?: boolean
          id?: string
          is_moodboard_public?: boolean
          is_private?: boolean
          listing_type?: string
          location_secured?: boolean
          progress_percent?: number
          props_needed?: string | null
          sponsorship_needed?: boolean
          status?: string
          timeline_end?: string | null
          timeline_start?: string | null
          title: string
          total_budget?: number
          updated_at?: string
          vendors_needed?: boolean
          venue?: string | null
        }
        Update: {
          allow_custom_roles?: boolean
          budget_range?: string | null
          client_chat_in_production?: boolean
          cover_image_url?: string | null
          created_at?: string
          creator_id?: string
          currency?: string
          deliverables?: Json | null
          description?: string | null
          equipment_needed?: string | null
          expected_outcome?: string | null
          hide_from_calendar?: boolean
          id?: string
          is_moodboard_public?: boolean
          is_private?: boolean
          listing_type?: string
          location_secured?: boolean
          progress_percent?: number
          props_needed?: string | null
          sponsorship_needed?: boolean
          status?: string
          timeline_end?: string | null
          timeline_start?: string | null
          title?: string
          total_budget?: number
          updated_at?: string
          vendors_needed?: boolean
          venue?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          platform: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          platform?: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          platform?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      questionnaire_responses: {
        Row: {
          created_at: string | null
          id: string
          responses: Json
          total_score: number
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          responses: Json
          total_score: number
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          responses?: Json
          total_score?: number
          user_id?: string
        }
        Relationships: []
      }
      rental_inquiries: {
        Row: {
          created_at: string
          id: string
          inquirer_id: string
          item_id: string
          message: string
          preferred_dates: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          inquirer_id: string
          item_id: string
          message: string
          preferred_dates?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          inquirer_id?: string
          item_id?: string
          message?: string
          preferred_dates?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rental_inquiries_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "store_items"
            referencedColumns: ["id"]
          },
        ]
      }
      reputation_scores: {
        Row: {
          completed_projects: number
          created_at: string
          id: string
          last_calculated_at: string
          on_time_delivery_rate: number
          overall_score: number
          response_rate: number
          review_count: number
          review_score: number
          updated_at: string
          user_id: string
        }
        Insert: {
          completed_projects?: number
          created_at?: string
          id?: string
          last_calculated_at?: string
          on_time_delivery_rate?: number
          overall_score?: number
          response_rate?: number
          review_count?: number
          review_score?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_projects?: number
          created_at?: string
          id?: string
          last_calculated_at?: string
          on_time_delivery_rate?: number
          overall_score?: number
          response_rate?: number
          review_count?: number
          review_score?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      reposts: {
        Row: {
          caption: string | null
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        Insert: {
          caption?: string | null
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reposts_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_posts: {
        Row: {
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_posts_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      skills: {
        Row: {
          category: string | null
          created_at: string | null
          id: string
          name: string
        }
        Insert: {
          category?: string | null
          created_at?: string | null
          id?: string
          name: string
        }
        Update: {
          category?: string | null
          created_at?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      store_item_categories: {
        Row: {
          created_at: string
          id: string
          name: string
          type: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          type: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          type?: string
        }
        Relationships: []
      }
      store_items: {
        Row: {
          amenities: string[] | null
          category_id: string | null
          contact_email: string | null
          contact_phone: string | null
          created_at: string
          credits_price: number | null
          currency: string
          description: string | null
          duration_minutes: number | null
          external_handle: string | null
          external_source: string | null
          external_url: string | null
          id: string
          images: string[] | null
          inventory_count: number | null
          is_digital: boolean | null
          is_active: boolean | null
          location: string | null
          price: number
          shopify_product_id: string | null
          shopify_variant_id: string | null
          store_id: string
          title: string
          type: string
          updated_at: string
        }
        Insert: {
          amenities?: string[] | null
          category_id?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          credits_price?: number | null
          currency?: string
          description?: string | null
          duration_minutes?: number | null
          external_handle?: string | null
          external_source?: string | null
          external_url?: string | null
          id?: string
          images?: string[] | null
          inventory_count?: number | null
          is_digital?: boolean | null
          is_active?: boolean | null
          location?: string | null
          price?: number
          shopify_product_id?: string | null
          shopify_variant_id?: string | null
          store_id: string
          title: string
          type: string
          updated_at?: string
        }
        Update: {
          amenities?: string[] | null
          category_id?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          credits_price?: number | null
          currency?: string
          description?: string | null
          duration_minutes?: number | null
          external_handle?: string | null
          external_source?: string | null
          external_url?: string | null
          id?: string
          images?: string[] | null
          inventory_count?: number | null
          is_digital?: boolean | null
          is_active?: boolean | null
          location?: string | null
          price?: number
          shopify_product_id?: string | null
          shopify_variant_id?: string | null
          store_id?: string
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "store_item_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_items_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_orders: {
        Row: {
          buyer_id: string
          created_at: string
          credits_spent: number | null
          id: string
          item_id: string
          notes: string | null
          payment_type: string
          platform_fee: number | null
          quantity: number
          seller_amount: number | null
          seller_payout_status: string | null
          status: string
          store_id: string
          stripe_payment_intent_id: string | null
          total_price: number
          updated_at: string
        }
        Insert: {
          buyer_id: string
          created_at?: string
          credits_spent?: number | null
          id?: string
          item_id: string
          notes?: string | null
          payment_type: string
          platform_fee?: number | null
          quantity?: number
          seller_amount?: number | null
          seller_payout_status?: string | null
          status?: string
          store_id: string
          stripe_payment_intent_id?: string | null
          total_price: number
          updated_at?: string
        }
        Update: {
          buyer_id?: string
          created_at?: string
          credits_spent?: number | null
          id?: string
          item_id?: string
          notes?: string | null
          payment_type?: string
          platform_fee?: number | null
          quantity?: number
          seller_amount?: number | null
          seller_payout_status?: string | null
          status?: string
          store_id?: string
          stripe_payment_intent_id?: string | null
          total_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_orders_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "store_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_orders_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      stores: {
        Row: {
          accepts_cash: boolean | null
          accepts_credits: boolean | null
          cover_image_url: string | null
          created_at: string
          description: string | null
          flat_shipping_cents: number
          id: string
          is_active: boolean | null
          logo_url: string | null
          name: string
          payout_enabled: boolean | null
          payout_method: string | null
          peerspace_url: string | null
          shopify_access_token: string | null
          shopify_store_url: string | null
          stripe_connect_account_id: string | null
          tax_line_cents: number
          tax_line_label: string | null
          updated_at: string
          user_id: string
          website_url: string | null
          import_status: string | null
          import_error: string | null
          import_count: number | null
          imported_at: string | null
        }
        Insert: {
          accepts_cash?: boolean | null
          accepts_credits?: boolean | null
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          flat_shipping_cents?: number
          id?: string
          is_active?: boolean | null
          logo_url?: string | null
          name: string
          payout_enabled?: boolean | null
          payout_method?: string | null
          peerspace_url?: string | null
          shopify_access_token?: string | null
          shopify_store_url?: string | null
          stripe_connect_account_id?: string | null
          tax_line_cents?: number
          tax_line_label?: string | null
          updated_at?: string
          user_id: string
          website_url?: string | null
          import_status?: string | null
          import_error?: string | null
          import_count?: number | null
          imported_at?: string | null
        }
        Update: {
          accepts_cash?: boolean | null
          accepts_credits?: boolean | null
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          flat_shipping_cents?: number
          id?: string
          is_active?: boolean | null
          logo_url?: string | null
          name?: string
          payout_enabled?: boolean | null
          payout_method?: string | null
          peerspace_url?: string | null
          shopify_access_token?: string | null
          shopify_store_url?: string | null
          stripe_connect_account_id?: string | null
          tax_line_cents?: number
          tax_line_label?: string | null
          updated_at?: string
          user_id?: string
          website_url?: string | null
          import_status?: string | null
          import_error?: string | null
          import_count?: number | null
          imported_at?: string | null
        }
        Relationships: []
      }
      stories: {
        Row: {
          created_at: string
          expires_at: string
          credit_user_id: string | null
          id: string
          is_live: boolean | null
          media_type: string
          media_url: string
          source_post_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          credit_user_id?: string | null
          expires_at?: string
          id?: string
          is_live?: boolean | null
          media_type: string
          media_url: string
          source_post_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          credit_user_id?: string | null
          expires_at?: string
          id?: string
          is_live?: boolean | null
          media_type?: string
          media_url?: string
          source_post_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      story_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          story_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          story_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          story_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_reactions_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      story_views: {
        Row: {
          id: string
          story_id: string
          viewed_at: string
          viewer_id: string
        }
        Insert: {
          id?: string
          story_id: string
          viewed_at?: string
          viewer_id: string
        }
        Update: {
          id?: string
          story_id?: string
          viewed_at?: string
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_views_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      stream_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          stream_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          stream_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          stream_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stream_reactions_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stream_reactions_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams_public"
            referencedColumns: ["id"]
          },
        ]
      }
      stream_tips: {
        Row: {
          amount: number
          created_at: string
          host_id: string
          id: string
          message: string | null
          stream_id: string
          tipper_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          host_id: string
          id?: string
          message?: string | null
          stream_id: string
          tipper_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          host_id?: string
          id?: string
          message?: string | null
          stream_id?: string
          tipper_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stream_tips_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stream_tips_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams_public"
            referencedColumns: ["id"]
          },
        ]
      }
      stream_viewers: {
        Row: {
          id: string
          joined_at: string
          last_seen: string
          left_at: string | null
          stream_id: string
          viewer_id: string
        }
        Insert: {
          id?: string
          joined_at?: string
          last_seen?: string
          left_at?: string | null
          stream_id: string
          viewer_id: string
        }
        Update: {
          id?: string
          joined_at?: string
          last_seen?: string
          left_at?: string | null
          stream_id?: string
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stream_viewers_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stream_viewers_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams_public"
            referencedColumns: ["id"]
          },
        ]
      }
      studio_bookings: {
        Row: {
          created_at: string
          credits_spent: number | null
          duration_hours: number | null
          end_time: string | null
          id: string
          item_id: string
          message: string | null
          owner_id: string
          owner_notes: string | null
          payment_type: string | null
          platform_fee: number | null
          requested_date: string
          requester_id: string
          seller_amount: number | null
          seller_payout_status: string | null
          start_time: string | null
          status: string
          stripe_payment_intent_id: string | null
          total_price: number | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          credits_spent?: number | null
          duration_hours?: number | null
          end_time?: string | null
          id?: string
          item_id: string
          message?: string | null
          owner_id: string
          owner_notes?: string | null
          payment_type?: string | null
          platform_fee?: number | null
          requested_date: string
          requester_id: string
          seller_amount?: number | null
          seller_payout_status?: string | null
          start_time?: string | null
          status?: string
          stripe_payment_intent_id?: string | null
          total_price?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          credits_spent?: number | null
          duration_hours?: number | null
          end_time?: string | null
          id?: string
          item_id?: string
          message?: string | null
          owner_id?: string
          owner_notes?: string | null
          payment_type?: string | null
          platform_fee?: number | null
          requested_date?: string
          requester_id?: string
          seller_amount?: number | null
          seller_payout_status?: string | null
          start_time?: string | null
          status?: string
          stripe_payment_intent_id?: string | null
          total_price?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "studio_bookings_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "store_items"
            referencedColumns: ["id"]
          },
        ]
      }
      studio_reviews: {
        Row: {
          booking_id: string | null
          created_at: string
          id: string
          item_id: string
          rating: number
          review: string | null
          reviewer_id: string
        }
        Insert: {
          booking_id?: string | null
          created_at?: string
          id?: string
          item_id: string
          rating: number
          review?: string | null
          reviewer_id: string
        }
        Update: {
          booking_id?: string | null
          created_at?: string
          id?: string
          item_id?: string
          rating?: number
          review?: string | null
          reviewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "studio_reviews_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: true
            referencedRelation: "studio_bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "studio_reviews_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "store_items"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      task_events: {
        Row: {
          contact_name: string | null
          created_at: string
          event_type: string
          id: string
          owner_user_id: string
          pipeline_item_id: string | null
          task_id: string | null
          task_title: string
        }
        Insert: {
          contact_name?: string | null
          created_at?: string
          event_type: string
          id?: string
          owner_user_id: string
          pipeline_item_id?: string | null
          task_id?: string | null
          task_title: string
        }
        Update: {
          contact_name?: string | null
          created_at?: string
          event_type?: string
          id?: string
          owner_user_id?: string
          pipeline_item_id?: string | null
          task_id?: string | null
          task_title?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_events_pipeline_item_id_fkey"
            columns: ["pipeline_item_id"]
            isOneToOne: false
            referencedRelation: "pipeline_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "contact_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          role: string
          team_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          role?: string
          team_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          role?: string
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          id: string
          name: string
          owner_user_id: string
          slug: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          owner_user_id: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          owner_user_id?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      ticket_orders: {
        Row: {
          created_at: string
          credits_spent: number
          currency: string
          event_id: string
          id: string
          needs_refund: boolean
          notes: string | null
          payment_method: string
          payment_status: string
          purchaser_email: string | null
          purchaser_name: string | null
          nearby_events_consent: boolean
          nearby_events_consent_at: string | null
          purchaser_phone: string | null
          purchaser_social: string | null
          purchaser_user_id: string | null
          quantity: number
          refund_amount_cents: number
          refunded_at: string | null
          source: string | null
          stripe_payment_intent_id: string | null
          stripe_session_id: string | null
          subtotal_cents: number
          total_cents: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          credits_spent?: number
          currency?: string
          event_id: string
          id?: string
          needs_refund?: boolean
          notes?: string | null
          payment_method?: string
          payment_status?: string
          purchaser_email?: string | null
          purchaser_name?: string | null
          nearby_events_consent?: boolean
          nearby_events_consent_at?: string | null
          purchaser_phone?: string | null
          purchaser_social?: string | null
          purchaser_user_id?: string | null
          quantity?: number
          refund_amount_cents?: number
          refunded_at?: string | null
          source?: string | null
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string | null
          subtotal_cents?: number
          total_cents?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          credits_spent?: number
          currency?: string
          event_id?: string
          id?: string
          needs_refund?: boolean
          notes?: string | null
          payment_method?: string
          payment_status?: string
          purchaser_email?: string | null
          purchaser_name?: string | null
          nearby_events_consent?: boolean
          nearby_events_consent_at?: string | null
          purchaser_phone?: string | null
          purchaser_social?: string | null
          purchaser_user_id?: string | null
          quantity?: number
          refund_amount_cents?: number
          refunded_at?: string | null
          source?: string | null
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string | null
          subtotal_cents?: number
          total_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_orders_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_tiers: {
        Row: {
          capacity: number | null
          created_at: string
          credits_price: number
          currency: string
          description: string | null
          event_id: string
          id: string
          is_active: boolean
          name: string
          price_cents: number
          quantity_sold: number
          sale_ends_at: string | null
          sale_starts_at: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          capacity?: number | null
          created_at?: string
          credits_price?: number
          currency?: string
          description?: string | null
          event_id: string
          id?: string
          is_active?: boolean
          name: string
          price_cents?: number
          quantity_sold?: number
          sale_ends_at?: string | null
          sale_starts_at?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          capacity?: number | null
          created_at?: string
          credits_price?: number
          currency?: string
          description?: string | null
          event_id?: string
          id?: string
          is_active?: boolean
          name?: string
          price_cents?: number
          quantity_sold?: number
          sale_ends_at?: string | null
          sale_starts_at?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_tiers_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          amount: number
          created_at: string
          currency: string
          description: string | null
          id: string
          metadata: Json | null
          status: string
          stripe_charge_id: string | null
          stripe_payment_intent_id: string | null
          type: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          metadata?: Json | null
          status?: string
          stripe_charge_id?: string | null
          stripe_payment_intent_id?: string | null
          type: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          metadata?: Json | null
          status?: string
          stripe_charge_id?: string | null
          stripe_payment_intent_id?: string | null
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      tv_episodes: {
        Row: {
          created_at: string
          description: string | null
          episode_number: number
          external_video_url: string | null
          id: string
          runtime_minutes: number | null
          season_id: string
          thumbnail_url: string | null
          title: string
          video_url: string | null
        }
        Insert: {
          created_at?: string
          description?: string | null
          episode_number: number
          external_video_url?: string | null
          id?: string
          runtime_minutes?: number | null
          season_id: string
          thumbnail_url?: string | null
          title: string
          video_url?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          episode_number?: number
          external_video_url?: string | null
          id?: string
          runtime_minutes?: number | null
          season_id?: string
          thumbnail_url?: string | null
          title?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tv_episodes_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "tv_seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_seasons: {
        Row: {
          content_id: string
          cover_art_url: string | null
          created_at: string
          description: string | null
          id: string
          season_number: number
          title: string | null
        }
        Insert: {
          content_id: string
          cover_art_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          season_number: number
          title?: string | null
        }
        Update: {
          content_id?: string
          cover_art_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          season_number?: number
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tv_seasons_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "network_content"
            referencedColumns: ["id"]
          },
        ]
      }
      typing_indicators: {
        Row: {
          conversation_id: string
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          conversation_id: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "typing_indicators_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
          id: string
        }
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
          id?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      user_creative_roles: {
        Row: {
          created_at: string | null
          custom_name: string | null
          description: string | null
          id: string
          role_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          custom_name?: string | null
          description?: string | null
          id?: string
          role_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          custom_name?: string | null
          description?: string | null
          id?: string
          role_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_creative_roles_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "creative_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_credits: {
        Row: {
          balance: number
          created_at: string
          earned_balance: number
          genesis_balance: number
          genesis_burned: number
          genesis_lifetime_minted: number
          id: string
          lifetime_earned: number
          lifetime_spent: number
          updated_at: string
          user_id: string
        }
        Insert: {
          balance?: number
          created_at?: string
          earned_balance?: number
          genesis_balance?: number
          genesis_burned?: number
          genesis_lifetime_minted?: number
          id?: string
          lifetime_earned?: number
          lifetime_spent?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          balance?: number
          created_at?: string
          earned_balance?: number
          genesis_balance?: number
          genesis_burned?: number
          genesis_lifetime_minted?: number
          id?: string
          lifetime_earned?: number
          lifetime_spent?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_energy: {
        Row: {
          created_at: string
          current_energy: number
          id: string
          last_activity_at: string | null
          last_regen_at: string
          max_energy: number
          streak_days: number
          streak_multiplier: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          current_energy?: number
          id?: string
          last_activity_at?: string | null
          last_regen_at?: string
          max_energy?: number
          streak_days?: number
          streak_multiplier?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_energy?: number
          id?: string
          last_activity_at?: string | null
          last_regen_at?: string
          max_energy?: number
          streak_days?: number
          streak_multiplier?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_passions: {
        Row: {
          created_at: string | null
          custom_name: string | null
          description: string | null
          id: string
          passion_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          custom_name?: string | null
          description?: string | null
          id?: string
          passion_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          custom_name?: string | null
          description?: string | null
          id?: string
          passion_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_passions_passion_id_fkey"
            columns: ["passion_id"]
            isOneToOne: false
            referencedRelation: "passions"
            referencedColumns: ["id"]
          },
        ]
      }
      user_reviews: {
        Row: {
          content: string | null
          created_at: string
          id: string
          is_verified: boolean
          project_id: string | null
          rating: number
          reviewed_user_id: string
          reviewer_id: string
          title: string | null
          updated_at: string
        }
        Insert: {
          content?: string | null
          created_at?: string
          id?: string
          is_verified?: boolean
          project_id?: string | null
          rating: number
          reviewed_user_id: string
          reviewer_id: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          content?: string | null
          created_at?: string
          id?: string
          is_verified?: boolean
          project_id?: string | null
          rating?: number
          reviewed_user_id?: string
          reviewer_id?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_reviews_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          granted_by: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          granted_by?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_skills: {
        Row: {
          created_at: string | null
          custom_name: string | null
          description: string | null
          id: string
          skill_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          custom_name?: string | null
          description?: string | null
          id?: string
          skill_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          custom_name?: string | null
          description?: string | null
          id?: string
          skill_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      watch_history: {
        Row: {
          completed: boolean | null
          content_id: string | null
          created_at: string
          duration_seconds: number | null
          episode_id: string | null
          id: string
          last_watched_at: string
          progress_seconds: number | null
          user_id: string
        }
        Insert: {
          completed?: boolean | null
          content_id?: string | null
          created_at?: string
          duration_seconds?: number | null
          episode_id?: string | null
          id?: string
          last_watched_at?: string
          progress_seconds?: number | null
          user_id: string
        }
        Update: {
          completed?: boolean | null
          content_id?: string | null
          created_at?: string
          duration_seconds?: number | null
          episode_id?: string | null
          id?: string
          last_watched_at?: string
          progress_seconds?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "watch_history_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "network_content"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_history_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "tv_episodes"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      consumer_creators: {
        Row: {
          avatar_url: string | null
          display_name: string | null
          user_id: string | null
        }
        Insert: {
          avatar_url?: string | null
          display_name?: string | null
          user_id?: string | null
        }
        Update: {
          avatar_url?: string | null
          display_name?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      consumer_live_streams: {
        Row: {
          created_at: string | null
          description: string | null
          ended_at: string | null
          external_url: string | null
          host_id: string | null
          id: string | null
          is_live: boolean | null
          playback_url: string | null
          replay_available: boolean | null
          replay_url: string | null
          started_at: string | null
          stream_type: string | null
          thumbnail_url: string | null
          title: string | null
          viewer_count: number | null
        }
        Insert: {
          created_at?: never
          description?: never
          ended_at?: never
          external_url?: never
          host_id?: never
          id?: never
          is_live?: never
          playback_url?: never
          replay_available?: never
          replay_url?: never
          started_at?: never
          stream_type?: never
          thumbnail_url?: never
          title?: never
          viewer_count?: never
        }
        Update: {
          created_at?: never
          description?: never
          ended_at?: never
          external_url?: never
          host_id?: never
          id?: never
          is_live?: never
          playback_url?: never
          replay_available?: never
          replay_url?: never
          started_at?: never
          stream_type?: never
          thumbnail_url?: never
          title?: never
          viewer_count?: never
        }
        Relationships: []
      }
      live_streams_public: {
        Row: {
          created_at: string | null
          description: string | null
          ended_at: string | null
          event_type: string | null
          external_url: string | null
          host_id: string | null
          id: string | null
          is_live: boolean | null
          is_virtual_event: boolean | null
          max_attendees: number | null
          mux_live_stream_id: string | null
          mux_playback_id: string | null
          parent_event_id: string | null
          playback_url: string | null
          replay_available: boolean | null
          replay_url: string | null
          requires_ticket: boolean | null
          rtmp_ingest_url: string | null
          rtmp_stream_key: string | null
          started_at: string | null
          stream_type: string | null
          thumbnail_focal_point: Json | null
          thumbnail_url: string | null
          ticket_price: number | null
          title: string | null
          total_tips: number | null
          viewer_count: number | null
        }
        Insert: {
          created_at?: string | null
          description?: string | null
          ended_at?: string | null
          event_type?: string | null
          external_url?: string | null
          host_id?: string | null
          id?: string | null
          is_live?: boolean | null
          is_virtual_event?: boolean | null
          max_attendees?: number | null
          mux_live_stream_id?: string | null
          mux_playback_id?: string | null
          parent_event_id?: string | null
          playback_url?: string | null
          replay_available?: boolean | null
          replay_url?: string | null
          requires_ticket?: boolean | null
          rtmp_ingest_url?: never
          rtmp_stream_key?: never
          started_at?: string | null
          stream_type?: string | null
          thumbnail_focal_point?: Json | null
          thumbnail_url?: string | null
          ticket_price?: number | null
          title?: string | null
          total_tips?: number | null
          viewer_count?: number | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          ended_at?: string | null
          event_type?: string | null
          external_url?: string | null
          host_id?: string | null
          id?: string | null
          is_live?: boolean | null
          is_virtual_event?: boolean | null
          max_attendees?: number | null
          mux_live_stream_id?: string | null
          mux_playback_id?: string | null
          parent_event_id?: string | null
          playback_url?: string | null
          replay_available?: boolean | null
          replay_url?: string | null
          requires_ticket?: boolean | null
          rtmp_ingest_url?: never
          rtmp_stream_key?: never
          started_at?: string | null
          stream_type?: string | null
          thumbnail_focal_point?: Json | null
          thumbnail_url?: string | null
          ticket_price?: number | null
          title?: string | null
          total_tips?: number | null
          viewer_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "live_streams_parent_event_id_fkey"
            columns: ["parent_event_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_streams_parent_event_id_fkey"
            columns: ["parent_event_id"]
            isOneToOne: false
            referencedRelation: "live_streams_public"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles_public: {
        Row: {
          access_level: Database["public"]["Enums"]["access_level"] | null
          access_status: string | null
          avatar_url: string | null
          bio: string | null
          city: string | null
          city_display: string | null
          city_key: string | null
          created_at: string | null
          display_name: string | null
          founding: boolean | null
          id: string | null
          is_suspended: boolean | null
          mindset_level: number | null
          onboarding_completed: boolean | null
          onboarding_level: number | null
          onboarding_score: number | null
          passion_seriousness: number | null
          social_links: Json | null
          suspended_at: string | null
          suspension_reason: string | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          access_level?: Database["public"]["Enums"]["access_level"] | null
          access_status?: string | null
          avatar_url?: string | null
          bio?: string | null
          city?: string | null
          city_display?: string | null
          city_key?: string | null
          created_at?: string | null
          display_name?: string | null
          id?: string | null
          is_suspended?: boolean | null
          mindset_level?: number | null
          onboarding_completed?: boolean | null
          onboarding_level?: number | null
          onboarding_score?: number | null
          passion_seriousness?: number | null
          social_links?: Json | null
          suspended_at?: string | null
          suspension_reason?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          access_level?: Database["public"]["Enums"]["access_level"] | null
          access_status?: string | null
          avatar_url?: string | null
          bio?: string | null
          city?: string | null
          city_display?: string | null
          city_key?: string | null
          created_at?: string | null
          display_name?: string | null
          id?: string | null
          is_suspended?: boolean | null
          mindset_level?: number | null
          onboarding_completed?: boolean | null
          onboarding_level?: number | null
          onboarding_score?: number | null
          passion_seriousness?: number | null
          social_links?: Json | null
          suspended_at?: string | null
          suspension_reason?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      accept_custom_role_proposal: {
        Args: {
          p_application_id: string
          p_custom_role_name: string
          p_reviewer_id: string
        }
        Returns: string
      }
      create_listening_party: {
        Args: {
          p_conversation_ids: string[]
          p_section_id?: string | null
          p_starts_at?: string | null
          p_starts_tz?: string | null
          p_title: string
          p_track_ids: string[]
        }
        Returns: string
      }
      end_listening_party: {
        Args: { p_party: string }
        Returns: undefined
      }
      listening_party_view: {
        Args: { p_party: string }
        Returns: Json
      }
      party_track_path: {
        Args: { p_party: string; p_track: string }
        Returns: string
      }
      calculate_reputation_score: {
        Args: { p_user_id: string }
        Returns: number
      }
      claim_chat_email_window: {
        Args: { p_conversation_id: string; p_user_id: string }
        Returns: boolean
      }
      can_manage_event: {
        Args: { p_event_id: string; p_user_id: string }
        Returns: boolean
      }
      create_guest_event_rsvp: {
        Args: {
          p_campaign_id?: string
          p_event_id: string
          p_guest_email: string
          p_guest_name: string
          p_guest_phone?: string
          p_nearby_consent?: boolean
        }
        Returns: Json
      }
      check_in_attendee: {
        Args: {
          p_event_id?: string
          p_method?: string
          p_notes?: string
          p_qr_code: string
        }
        Returns: Json
      }
      city_to_state: { Args: { input: string }; Returns: string }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      email_queue_dispatch: { Args: never; Returns: undefined }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      ensure_default_pipeline: {
        Args: { p_pipeline_id?: string; p_user_id: string }
        Returns: string
      }
      get_admin_user_data: {
        Args: never
        Returns: {
          access_status: string
          city: string
          created_at: string
          display_name: string
          email: string
          mindset_level: number
          phone: string
          user_id: string
          is_suspended: boolean
          suspension_reason: string
          deleted_at: string
        }[]
      }
      get_artist_payout_status: {
        Args: { artist_user_id: string }
        Returns: {
          has_connect_account: boolean
          payout_enabled: boolean
        }[]
      }
      get_attendee_crm_profile: {
        Args: { p_email: string; p_user_id?: string }
        Returns: Json
      }
      get_audience_estimate: { Args: { filter: Json }; Returns: number }
      get_audience_preview: {
        Args: { filter: Json; p_limit?: number }
        Returns: {
          avatar_url: string
          city: string
          display_name: string
          interests: string[]
          last_active_at: string
          user_id: string
        }[]
      }
      get_campaign_analytics: { Args: { p_event_id?: string }; Returns: Json }
      get_client_project_by_token: { Args: { p_token: string }; Returns: Json }
      get_my_ether_id: { Args: never; Returns: Json }
      refresh_my_ether_id_token: { Args: never; Returns: string }
      get_ether_id_by_token: { Args: { p_token: string }; Returns: Json }
      ensure_ether_id_pass: { Args: { p_pass_type_id: string }; Returns: Json }
      public_event_share: {
        Args: { p_ref: string }
        Returns: {
          id: string
          slug: string
          title: string
          host_name: string
          start_date: string
          timezone: string | null
          venue: string | null
          city: string | null
          image_url: string | null
        }[]
      }
      public_event_attendance_count: {
        Args: { p_event_id: string }
        Returns: number
      }
      my_event_reminder_enabled: {
        Args: { p_event_id: string }
        Returns: boolean
      }
      set_my_event_reminder: {
        Args: { p_event_id: string; p_enabled: boolean }
        Returns: boolean
      }
      dispatch_attendee_event_reminders: {
        Args: { p_now?: string }
        Returns: number
      }
      public_event_guest_preview: {
        Args: { p_event_id: string; p_order_id?: string; p_rsvp_id?: string }
        Returns: Json
      }
      public_event_host_notes: {
        Args: { p_event_id: string; p_order_id?: string; p_rsvp_id?: string }
        Returns: string
      }
      public_event_location: {
        Args: { p_event_id: string; p_order_id?: string; p_rsvp_id?: string }
        Returns: string
      }
      public_host_stats: {
        Args: { p_user_id: string }
        Returns: Json
      }
      host_follower_count: {
        Args: { p_user_id: string }
        Returns: number
      }
      host_event_address: {
        Args: { p_event_id: string }
        Returns: string
      }
      event_password_ok: {
        Args: { p_event_id: string; p_password: string }
        Returns: boolean
      }
      set_event_access: {
        Args: {
          p_event_id: string
          p_hide_address: boolean
          p_private_address: string
          p_password: string
          p_password_protected: boolean
          p_host_notes?: string
          p_hide_host_notes?: boolean
        }
        Returns: undefined
      }
      release_abandoned_ticket_orders: {
        Args: { p_older_than?: string }
        Returns: number
      }
      host_event_attendance_counts: {
        Args: { p_event_ids: string[] }
        Returns: {
          event_id: string
          going: number
          waitlist: number
        }[]
      }
      claim_waitlist_invite: {
        Args: { p_token: string }
        Returns: undefined
      }
      export_waitlist: {
        Args: { p_src?: string; p_week?: string }
        Returns: {
          created_at: string
          email: string
          email_me: boolean
          founding: boolean
          ig_handle: string
          name: string
          ref_code: string
          referred_by: string
          src: string
          what_do_you_make: string
        }[]
      }
      get_or_create_direct_conversation: {
        Args: { p_other: string }
        Returns: string
      }
      get_own_post_view_counts: {
        Args: { p_post_ids?: string[] | null }
        Returns: {
          post_id: string
          view_count: number
        }[]
      }
      get_own_view_dashboard: {
        Args: never
        Returns: {
          photo_views_30d: number
          video_views_30d: number
          views_30d: number
        }[]
      }
      import_waitlist: {
        Args: { p_rows: Json; p_src: string }
        Returns: {
          email: string
          outcome: string
        }[]
      }
      invite_waitlist: {
        Args: { p_ids: string[] }
        Returns: {
          email: string
          id: string
          invite_token: string
        }[]
      }
      join_waitlist: {
        Args: {
          p_company?: string
          p_email: string
          p_email_me: boolean
          p_ig_handle?: string
          p_name: string
          p_ref?: string
          p_src?: string
          p_what_do_you_make?: string
        }
        Returns: string
      }
      list_waitlist_admin: {
        Args: { p_src?: string }
        Returns: {
          converted_at: string
          created_at: string
          email: string
          founding: boolean
          id: string
          invite_token: string
          invited_at: string
          name: string
          ref_code: string
          referred_by: string
          src: string
        }[]
      }
      preview_waitlist_invite: {
        Args: { p_token: string }
        Returns: string
      }
      get_platform_stats: {
        Args: never
        Returns: {
          total_cities: number
          total_creators: number
          total_events: number
          total_projects: number
        }[]
      }
      get_public_creator_profile: {
        Args: { creator_user_id: string }
        Returns: {
          avatar_url: string
          display_name: string
        }[]
      }
      get_user_emails_for_admin: {
        Args: never
        Returns: {
          email: string
          user_id: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      increment_stream_tips: {
        Args: { p_stream_id: string; p_tip_amount: number }
        Returns: undefined
      }
      is_board_member: {
        Args: { p_board_id: string; p_user_id: string }
        Returns: boolean
      }
      is_conversation_participant: {
        Args: { conv_id: string; uid: string }
        Returns: boolean
      }
      is_project_client: {
        Args: { p_project_id: string; p_user_id: string }
        Returns: boolean
      }
      is_project_creator: {
        Args: { p_project_id: string; p_user_id: string }
        Returns: boolean
      }
      is_team_admin: {
        Args: { p_team_id: string; p_user_id: string }
        Returns: boolean
      }
      is_team_member: {
        Args: { p_team_id: string; p_user_id: string }
        Returns: boolean
      }
      is_user_blocked: {
        Args: { uid1: string; uid2: string }
        Returns: boolean
      }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      normalize_state: { Args: { input: string }; Returns: string }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      record_post_view: {
        Args: { p_post_id: string }
        Returns: undefined
      }
      share_messages_to_project_main: {
        Args: { p_message_ids: string[] }
        Returns: number
      }
      touch_host_presence: {
        Args: { p_stream_id: string }
        Returns: undefined
      }
      touch_last_active: { Args: never; Returns: undefined }
      close_stale_live_streams: { Args: never; Returns: number }
      viewer_liked_story: {
        Args: { p_story_id: string; p_owner: string }
        Returns: boolean
      }
      upsert_attendee_note: {
        Args: { p_email: string; p_note: string; p_user_id: string }
        Returns: string
      }
    }
    Enums: {
      access_level: "level_1" | "level_2" | "level_3"
      app_role: "admin" | "moderator" | "user"
      creator_role_type:
        | "model"
        | "chef"
        | "dj"
        | "dancer"
        | "filmmaker"
        | "photographer"
        | "musician"
        | "artist"
      group_member_role: "owner" | "moderator" | "member"
      group_visibility: "public" | "private" | "discoverable"
      network_content_type: "short_film" | "feature_film" | "tv_show"
      partner_category:
        | "studio"
        | "venue"
        | "cafe"
        | "housing"
        | "equipment"
        | "transport"
        | "service"
        | "other"
      submission_status: "pending" | "approved" | "rejected"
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
    Enums: {
      access_level: ["level_1", "level_2", "level_3"],
      app_role: ["admin", "moderator", "user"],
      creator_role_type: [
        "model",
        "chef",
        "dj",
        "dancer",
        "filmmaker",
        "photographer",
        "musician",
        "artist",
      ],
      group_member_role: ["owner", "moderator", "member"],
      group_visibility: ["public", "private", "discoverable"],
      network_content_type: ["short_film", "feature_film", "tv_show"],
      partner_category: [
        "studio",
        "venue",
        "cafe",
        "housing",
        "equipment",
        "transport",
        "service",
        "other",
      ],
      submission_status: ["pending", "approved", "rejected"],
    },
  },
} as const
