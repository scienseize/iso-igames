
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "game_events": {
                  Row: {
                    "clock_ms": number,"created_at": string,"game_id": string,"id": string,"on_court_away": (string)[],"on_court_home": (string)[],"period": number,"player_id": string | null,"shot_x": number | null,"shot_y": number | null,"side": Database["public"]['Enums']["side"],"type": Database["public"]['Enums']["event_type"],"voided": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "clock_ms": number,"created_at"?: string,"game_id": string,"id"?: string,"on_court_away"?: (string)[],"on_court_home"?: (string)[],"period": number,"player_id"?: string | null,"shot_x"?: number | null,"shot_y"?: number | null,"side": Database["public"]['Enums']["side"],"type": Database["public"]['Enums']["event_type"],"voided"?: boolean
                  }
                  Update: {
                    "clock_ms"?: number,"created_at"?: string,"game_id"?: string,"id"?: string,"on_court_away"?: (string)[],"on_court_home"?: (string)[],"period"?: number,"player_id"?: string | null,"shot_x"?: number | null,"shot_y"?: number | null,"side"?: Database["public"]['Enums']["side"],"type"?: Database["public"]['Enums']["event_type"],"voided"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "game_events_game_id_fkey"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "game_score"
      referencedColumns: ["game_id"]
    },{
      foreignKeyName: "game_events_game_id_fkey"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "games"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_events_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    }
                  ]
                },"game_players": {
                  Row: {
                    "game_id": string,"player_id": string,"side": Database["public"]['Enums']["side"]
                  }
                  ComputedFields: never
                  Insert: {
                    "game_id": string,"player_id": string,"side": Database["public"]['Enums']["side"]
                  }
                  Update: {
                    "game_id"?: string,"player_id"?: string,"side"?: Database["public"]['Enums']["side"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "game_players_game_id_fkey"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "game_score"
      referencedColumns: ["game_id"]
    },{
      foreignKeyName: "game_players_game_id_fkey"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "games"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    }
                  ]
                },"game_scorer_pins": {
                  Row: {
                    "expires_at": string,"failed_attempts": number,"game_id": string,"pin_hash": string,"session_hashes": (string)[],"side": Database["public"]['Enums']["side"]
                  }
                  ComputedFields: never
                  Insert: {
                    "expires_at": string,"failed_attempts"?: number,"game_id": string,"pin_hash": string,"session_hashes"?: (string)[],"side": Database["public"]['Enums']["side"]
                  }
                  Update: {
                    "expires_at"?: string,"failed_attempts"?: number,"game_id"?: string,"pin_hash"?: string,"session_hashes"?: (string)[],"side"?: Database["public"]['Enums']["side"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "game_scorer_pins_game_id_fkey"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "game_score"
      referencedColumns: ["game_id"]
    },{
      foreignKeyName: "game_scorer_pins_game_id_fkey"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "games"
      referencedColumns: ["id"]
    }
                  ]
                },"games": {
                  Row: {
                    "away_team_id": string,"clock_ms": number,"created_at": string,"ended_at": string | null,"home_team_id": string,"id": string,"on_court_away": (string)[],"on_court_home": (string)[],"period": number,"possession": Database["public"]['Enums']["side"] | null,"rules": NonNullable<Json>,"scheduled_at": string | null,"shot_clock_ms": number,"started_at": string | null,"status": Database["public"]['Enums']["game_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "away_team_id": string,"clock_ms"?: number,"created_at"?: string,"ended_at"?: string | null,"home_team_id": string,"id"?: string,"on_court_away"?: (string)[],"on_court_home"?: (string)[],"period"?: number,"possession"?: Database["public"]['Enums']["side"] | null,"rules"?: NonNullable<Json>,"scheduled_at"?: string | null,"shot_clock_ms"?: number,"started_at"?: string | null,"status"?: Database["public"]['Enums']["game_status"]
                  }
                  Update: {
                    "away_team_id"?: string,"clock_ms"?: number,"created_at"?: string,"ended_at"?: string | null,"home_team_id"?: string,"id"?: string,"on_court_away"?: (string)[],"on_court_home"?: (string)[],"period"?: number,"possession"?: Database["public"]['Enums']["side"] | null,"rules"?: NonNullable<Json>,"scheduled_at"?: string | null,"shot_clock_ms"?: number,"started_at"?: string | null,"status"?: Database["public"]['Enums']["game_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "games_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "games_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"organizers": {
                  Row: {
                    "user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "user_id": string
                  }
                  Update: {
                    "user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"players": {
                  Row: {
                    "id": string,"jersey_number": number | null,"name": string,"team_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"jersey_number"?: number | null,"name": string,"team_id"?: string | null
                  }
                  Update: {
                    "id"?: string,"jersey_number"?: number | null,"name"?: string,"team_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "players_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "color": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"id"?: string,"name": string
                  }
                  Update: {
                    "color"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "game_score": {
                  Row: {
                    "away_points": number | null,"game_id": string,"home_points": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"player_career_stats": {
                  Row: {
                    "apg": number | null,"ast": number | null,"blk": number | null,"fg_pct": number | null,"fg3_pct": number | null,"fg3a": number | null,"fg3m": number | null,"fga": number | null,"fgm": number | null,"ft_pct": number | null,"fta": number | null,"ftm": number | null,"games": number | null,"mpg": number | null,"player_id": string,"plus_minus": number | null,"points": number | null,"ppg": number | null,"reb": number | null,"rpg": number | null,"sec_played": number | null,"stl": number | null,"tov": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "game_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    }
                  ]
                },"player_game_stats": {
                  Row: {
                    "ast": number | null,"blk": number | null,"dreb": number | null,"fg_pct": number | null,"fg3_pct": number | null,"fg3a": number | null,"fg3m": number | null,"fga": number | null,"fgm": number | null,"ft_pct": number | null,"fta": number | null,"ftm": number | null,"game_id": string,"oreb": number | null,"pf": number | null,"played": boolean | null,"player_id": string,"plus_minus": number | null,"points": number | null,"reb": number | null,"sec_played": number | null,"side": Database["public"]['Enums']["side"],"stl": number | null,"tov": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "game_players_game_id_fkey"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "game_score"
      referencedColumns: ["game_id"]
    },{
      foreignKeyName: "game_players_game_id_fkey"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "games"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    }
                  ]
                },"scored_events": {
                  Row: {
                    "clock_ms": number,"created_at": string,"game_id": string,"id": string,"on_court_away": (string)[],"on_court_home": (string)[],"period": number,"player_id": string | null,"points": number | null,"side": Database["public"]['Enums']["side"],"type": Database["public"]['Enums']["event_type"],"voided": boolean
                  }
                  ComputedFields: never
                  Insert: {
                           "clock_ms"?: number | null,"created_at"?: string | null,"game_id"?: string | null,"id"?: string | null,"on_court_away"?: (string)[] | null,"on_court_home"?: (string)[] | null,"period"?: number | null,"player_id"?: string | null,"points"?: never,"side"?: Database["public"]['Enums']["side"] | null,"type"?: Database["public"]['Enums']["event_type"] | null,"voided"?: boolean | null
                         }
                        Update: {
                           "clock_ms"?: number | null,"created_at"?: string | null,"game_id"?: string | null,"id"?: string | null,"on_court_away"?: (string)[] | null,"on_court_home"?: (string)[] | null,"period"?: number | null,"player_id"?: string | null,"points"?: never,"side"?: Database["public"]['Enums']["side"] | null,"type"?: Database["public"]['Enums']["event_type"] | null,"voided"?: boolean | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "game_events_game_id_fkey"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "game_score"
      referencedColumns: ["game_id"]
    },{
      foreignKeyName: "game_events_game_id_fkey"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "games"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_events_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    }
                  ]
                },"team_period_stats": {
                  Row: {
                    "fouls": number | null,"game_id": string,"period": number,"points": number | null,"side": Database["public"]['Enums']["side"],"timeouts": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "game_events_game_id_fkey"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "game_score"
      referencedColumns: ["game_id"]
    },{
      foreignKeyName: "game_events_game_id_fkey"
      columns: ["game_id"]
isOneToOne: false
      referencedRelation: "games"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "check_scorer_pin":
{ Args: { "p_game_id": string,"p_pin": string,"p_side": Database["public"]['Enums']["side"] }; Returns: boolean
                           },
"get_scorer_pin_status":
{ Args: { "p_game_id": string,"p_side": Database["public"]['Enums']["side"] }; Returns: {
              "expired": boolean,"expires_at": string,"locked": boolean
            }[]
                           },
"is_organizer":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"record_event":
{ Args: { "p_event": Json,"p_game_id": string,"p_pin": string,"p_side": Database["public"]['Enums']["side"] }; Returns: string
                           },
"replace_game_rosters":
{ Args: { "p_away": (string)[],"p_game_id": string,"p_home": (string)[] }; Returns: undefined
                           },
"scorer_login":
{ Args: { "p_game_id": string,"p_pin": string,"p_side": Database["public"]['Enums']["side"] }; Returns: {
              "status": string,"token": string
            }[]
                           },
"set_lineup":
{ Args: { "p_game_id": string,"p_pin": string,"p_player_ids": (string)[],"p_side": Database["public"]['Enums']["side"] }; Returns: boolean
                           },
"set_scorer_pin":
{ Args: { "p_game_id": string,"p_side": Database["public"]['Enums']["side"] }; Returns: string
                           },
"verify_scorer_pin":
{ Args: { "p_game_id": string,"p_pin": string,"p_side": Database["public"]['Enums']["side"] }; Returns: string
                           },
"void_event":
{ Args: { "p_event_id": string,"p_pin": string }; Returns: boolean
                           }
          }
          Enums: {
            "event_type": "fg2_made"|"fg2_miss"|"fg3_made"|"fg3_miss"|"ft_made"|"ft_miss"|"oreb"|"dreb"|"ast"|"stl"|"blk"|"tov"|"foul"|"timeout","game_status": "scheduled"|"live"|"final","side": "home"|"away"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "event_type": ["fg2_made", "fg2_miss", "fg3_made", "fg3_miss", "ft_made", "ft_miss", "oreb", "dreb", "ast", "stl", "blk", "tov", "foul", "timeout"],"game_status": ["scheduled", "live", "final"],"side": ["home", "away"]
          }
        }
} as const
