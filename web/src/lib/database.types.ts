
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
            "alerts_sent": {
                  Row: {
                    "at": string,"kind": string,"room_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"kind": string,"room_id": string,"user_id": string
                  }
                  Update: {
                    "at"?: string,"kind"?: string,"room_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "alerts_sent_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alerts_sent_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"bill_item_claims": {
                  Row: {
                    "item_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "item_id": string,"user_id"?: string
                  }
                  Update: {
                    "item_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bill_item_claims_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "bill_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bill_item_claims_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"bill_items": {
                  Row: {
                    "expense_id": string,"id": string,"name": string,"price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "expense_id": string,"id"?: string,"name": string,"price": number
                  }
                  Update: {
                    "expense_id"?: string,"id"?: string,"name"?: string,"price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "bill_items_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    }
                  ]
                },"crowd_reports": {
                  Row: {
                    "at": string,"busy": number,"id": number,"place_id": number,"reporter": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"busy": number,"id"?: number,"place_id": number,"reporter"?: string | null
                  }
                  Update: {
                    "at"?: string,"busy"?: number,"id"?: number,"place_id"?: number,"reporter"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "crowd_reports_place_id_fkey"
      columns: ["place_id"]
isOneToOne: false
      referencedRelation: "places"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "crowd_reports_reporter_fkey"
      columns: ["reporter"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "id": number,"link": string | null,"starts_at": string,"title": string,"venue": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: number,"link"?: string | null,"starts_at": string,"title": string,"venue"?: string | null
                  }
                  Update: {
                    "id"?: number,"link"?: string | null,"starts_at"?: string,"title"?: string,"venue"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"expense_shares": {
                  Row: {
                    "expense_id": string,"id": number,"paid": number,"share": number,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "expense_id": string,"id"?: number,"paid"?: number,"share": number,"user_id"?: string | null
                  }
                  Update: {
                    "expense_id"?: string,"id"?: number,"paid"?: number,"share"?: number,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_shares_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_shares_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"expenses": {
                  Row: {
                    "amount": number,"category": string | null,"client_id": string | null,"created_at": string,"created_by": string | null,"description": string | null,"group_id": string,"id": string,"payer": string | null,"receipt_path": string | null,"room_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"category"?: string | null,"client_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"group_id": string,"id"?: string,"payer"?: string | null,"receipt_path"?: string | null,"room_id"?: string | null
                  }
                  Update: {
                    "amount"?: number,"category"?: string | null,"client_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"group_id"?: string,"id"?: string,"payer"?: string | null,"receipt_path"?: string | null,"room_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_payer_fkey"
      columns: ["payer"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    }
                  ]
                },"fare_quotes": {
                  Row: {
                    "id": number,"km": number | null,"price": number,"quoted_at": string,"rainy": boolean,"route": string,"source": string,"vehicle": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: number,"km"?: number | null,"price": number,"quoted_at": string,"rainy"?: boolean,"route": string,"source"?: string,"vehicle": string
                  }
                  Update: {
                    "id"?: number,"km"?: number | null,"price"?: number,"quoted_at"?: string,"rainy"?: boolean,"route"?: string,"source"?: string,"vehicle"?: string
                  }
                  Relationships: [
                    
                  ]
                },"group_members": {
                  Row: {
                    "group_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"user_id": string
                  }
                  Update: {
                    "group_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_members_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"groups": {
                  Row: {
                    "created_by": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_by"?: string,"id"?: string,"name": string
                  }
                  Update: {
                    "created_by"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "groups_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"hostels": {
                  Row: {
                    "curfew": string,"gate": unknown,"id": number,"lat": number | null,"lng": number | null,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "curfew": string,"gate": unknown,"id"?: number,"lat"?: never,"lng"?: never,"name": string
                  }
                  Update: {
                    "curfew"?: string,"gate"?: unknown,"id"?: number,"lat"?: never,"lng"?: never,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"locations": {
                  Row: {
                    "at": string,"lat": number | null,"lng": number | null,"pos": unknown,"room_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"lat"?: never,"lng"?: never,"pos": unknown,"room_id": string,"user_id"?: string
                  }
                  Update: {
                    "at"?: string,"lat"?: never,"lng"?: never,"pos"?: unknown,"room_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "locations_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "locations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"model_params": {
                  Row: {
                    "n": number,"name": string,"params": NonNullable<Json>,"trained_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "n": number,"name": string,"params": NonNullable<Json>,"trained_at"?: string
                  }
                  Update: {
                    "n"?: number,"name"?: string,"params"?: NonNullable<Json>,"trained_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"place_hours": {
                  Row: {
                    "closes": string,"opens": string,"place_id": number,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "closes": string,"opens": string,"place_id": number,"weekday": number
                  }
                  Update: {
                    "closes"?: string,"opens"?: string,"place_id"?: number,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "place_hours_place_id_fkey"
      columns: ["place_id"]
isOneToOne: false
      referencedRelation: "places"
      referencedColumns: ["id"]
    }
                  ]
                },"places": {
                  Row: {
                    "best_time": string | null,"id": number,"lat": number | null,"lng": number | null,"loc": unknown,"name": string,"photos": (string)[],"price_max": number | null,"price_min": number | null,"stay_min": number | null,"student_discount": string | null,"tags": (string)[],"tips": string | null,"verified": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "best_time"?: string | null,"id"?: number,"lat"?: never,"lng"?: never,"loc": unknown,"name": string,"photos"?: (string)[],"price_max"?: number | null,"price_min"?: number | null,"stay_min"?: number | null,"student_discount"?: string | null,"tags"?: (string)[],"tips"?: string | null,"verified"?: boolean
                  }
                  Update: {
                    "best_time"?: string | null,"id"?: number,"lat"?: never,"lng"?: never,"loc"?: unknown,"name"?: string,"photos"?: (string)[],"price_max"?: number | null,"price_min"?: number | null,"stay_min"?: number | null,"student_discount"?: string | null,"tags"?: (string)[],"tips"?: string | null,"verified"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"plans": {
                  Row: {
                    "created_at": string,"id": string,"leave_by": string | null,"room_id": string,"stops": NonNullable<Json>,"summary": NonNullable<Json>,"vehicles": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"leave_by"?: string | null,"room_id": string,"stops": NonNullable<Json>,"summary"?: NonNullable<Json>,"vehicles"?: Json | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"leave_by"?: string | null,"room_id"?: string,"stops"?: NonNullable<Json>,"summary"?: NonNullable<Json>,"vehicles"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "plans_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    }
                  ]
                },"private_prefs": {
                  Row: {
                    "budget": number,"food": string,"mood": string,"room_id": string,"user_id": string,"walk_limit_m": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "budget": number,"food": string,"mood": string,"room_id": string,"user_id"?: string,"walk_limit_m"?: number | null
                  }
                  Update: {
                    "budget"?: number,"food"?: string,"mood"?: string,"room_id"?: string,"user_id"?: string,"walk_limit_m"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "private_prefs_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "private_prefs_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "emergency_contacts": NonNullable<Json>,"hostel_id": number | null,"id": string,"is_admin": boolean,"language": string,"monthly_budget": number | null,"name": string,"upi_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "emergency_contacts"?: NonNullable<Json>,"hostel_id"?: number | null,"id": string,"is_admin"?: boolean,"language"?: string,"monthly_budget"?: number | null,"name"?: string,"upi_id"?: string | null
                  }
                  Update: {
                    "emergency_contacts"?: NonNullable<Json>,"hostel_id"?: number | null,"id"?: string,"is_admin"?: boolean,"language"?: string,"monthly_budget"?: number | null,"name"?: string,"upi_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_hostel_id_fkey"
      columns: ["hostel_id"]
isOneToOne: false
      referencedRelation: "hostels"
      referencedColumns: ["id"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "endpoint": string,"id": number,"keys": NonNullable<Json>,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "endpoint": string,"id"?: number,"keys": NonNullable<Json>,"user_id"?: string
                  }
                  Update: {
                    "endpoint"?: string,"id"?: number,"keys"?: NonNullable<Json>,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reviews": {
                  Row: {
                    "approved": boolean,"created_at": string,"id": number,"place_id": number,"rating": number,"tip": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved"?: boolean,"created_at"?: string,"id"?: number,"place_id": number,"rating": number,"tip"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "approved"?: boolean,"created_at"?: string,"id"?: number,"place_id"?: number,"rating"?: number,"tip"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_place_id_fkey"
      columns: ["place_id"]
isOneToOne: false
      referencedRelation: "places"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"room_members": {
                  Row: {
                    "checked_in_at": string | null,"joined_at": string,"left_at": string | null,"left_prediction": Json | null,"room_id": string,"shares_location": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_in_at"?: string | null,"joined_at"?: string,"left_at"?: string | null,"left_prediction"?: Json | null,"room_id": string,"shares_location"?: boolean,"user_id": string
                  }
                  Update: {
                    "checked_in_at"?: string | null,"joined_at"?: string,"left_at"?: string | null,"left_prediction"?: Json | null,"room_id"?: string,"shares_location"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "room_members_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "room_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"rooms": {
                  Row: {
                    "chosen_plan": string | null,"curfew": string,"group_id": string | null,"hostel_id": number | null,"id": string,"organiser": string,"outing_date": string,"shortlist": (number)[],"status": string,"title": string,"vote_deadline": string | null,"winner_place": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chosen_plan"?: string | null,"curfew"?: string,"group_id"?: string | null,"hostel_id"?: number | null,"id"?: string,"organiser"?: string,"outing_date"?: string,"shortlist"?: (number)[],"status"?: string,"title"?: string,"vote_deadline"?: string | null,"winner_place"?: number | null
                  }
                  Update: {
                    "chosen_plan"?: string | null,"curfew"?: string,"group_id"?: string | null,"hostel_id"?: number | null,"id"?: string,"organiser"?: string,"outing_date"?: string,"shortlist"?: (number)[],"status"?: string,"title"?: string,"vote_deadline"?: string | null,"winner_place"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "rooms_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rooms_hostel_id_fkey"
      columns: ["hostel_id"]
isOneToOne: false
      referencedRelation: "hostels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rooms_organiser_fkey"
      columns: ["organiser"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rooms_winner_place_fkey"
      columns: ["winner_place"]
isOneToOne: false
      referencedRelation: "places"
      referencedColumns: ["id"]
    }
                  ]
                },"settlements": {
                  Row: {
                    "amount": number,"created_at": string,"from_user": string | null,"group_id": string,"id": string,"paid": boolean,"to_user": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"from_user"?: string | null,"group_id": string,"id"?: string,"paid"?: boolean,"to_user"?: string | null
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"from_user"?: string | null,"group_id"?: string,"id"?: string,"paid"?: boolean,"to_user"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "settlements_from_user_fkey"
      columns: ["from_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlements_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlements_to_user_fkey"
      columns: ["to_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"sos_alerts": {
                  Row: {
                    "at": string,"id": number,"lat": number | null,"lng": number | null,"pos": unknown,"resolved_at": string | null,"room_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"id"?: number,"lat"?: never,"lng"?: never,"pos"?: unknown,"resolved_at"?: string | null,"room_id": string,"user_id"?: string
                  }
                  Update: {
                    "at"?: string,"id"?: number,"lat"?: never,"lng"?: never,"pos"?: unknown,"resolved_at"?: string | null,"room_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sos_alerts_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sos_alerts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"trips": {
                  Row: {
                    "depart_hour": number | null,"fare": number | null,"id": number,"km": number | null,"late": boolean | null,"minutes": number | null,"place_id": number | null,"predicted_fare": number | null,"predicted_p90": number | null,"risk_at_leave": number | null,"route": string | null,"started_at": string | null,"vehicle": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "depart_hour"?: number | null,"fare"?: number | null,"id"?: number,"km"?: number | null,"late"?: boolean | null,"minutes"?: number | null,"place_id"?: number | null,"predicted_fare"?: number | null,"predicted_p90"?: number | null,"risk_at_leave"?: number | null,"route"?: string | null,"started_at"?: string | null,"vehicle"?: string | null
                  }
                  Update: {
                    "depart_hour"?: number | null,"fare"?: number | null,"id"?: number,"km"?: number | null,"late"?: boolean | null,"minutes"?: number | null,"place_id"?: number | null,"predicted_fare"?: number | null,"predicted_p90"?: number | null,"risk_at_leave"?: number | null,"route"?: string | null,"started_at"?: string | null,"vehicle"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "trips_place_id_fkey"
      columns: ["place_id"]
isOneToOne: false
      referencedRelation: "places"
      referencedColumns: ["id"]
    }
                  ]
                },"votes": {
                  Row: {
                    "ranking": (number)[],"room_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ranking": (number)[],"room_id": string,"user_id"?: string
                  }
                  Update: {
                    "ranking"?: (number)[],"room_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "votes_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "votes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_expense":
{ Args: { "p_amount": number,"p_category": string,"p_client_id"?: string,"p_description": string,"p_group": string,"p_items"?: Json,"p_people": Json,"p_room": string }; Returns: string
                           },
"close_vote":
{ Args: { "rid": string }; Returns: number
                           },
"crowd_avg":
{ Args: { "pid": number }; Returns: number
                           },
"crowd_by_hour":
{ Args: { "dow": number,"pid": number }; Returns: {
              "hour": number,"level": number,"reports": number
            }[]
                           },
"data_quality":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"delete_my_data":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"due_alerts":
{ Args: Record<PropertyKey, never>; Returns: {
              "body": string,"endpoint": string,"keys": Json,"title": string,"url": string,"user_id": string
            }[]
                           },
"export_my_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"group_balances":
{ Args: { "gid": string }; Returns: {
              "name": string,"net": number,"upi_id": string,"user_id": string
            }[]
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_group_member":
{ Args: { "gid": string }; Returns: boolean
                           },
"is_room_member":
{ Args: { "rid": string }; Returns: boolean
                           },
"my_groups":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"last_outing": string,"members": number,"name": string
            }[]
                           },
"place_ratings":
{ Args: Record<PropertyKey, never>; Returns: {
              "place_id": number,"rating": number,"reviews": number
            }[]
                           },
"place_tips":
{ Args: { "pid": number }; Returns: {
              "at": string,"name": string,"rating": number,"tip": string
            }[]
                           },
"room_ballot_count":
{ Args: { "rid": string }; Returns: number
                           },
"room_budget_range":
{ Args: { "rid": string }; Returns: (number)[]
                           },
"room_group_prefs":
{ Args: { "rid": string }; Returns: {
              "budget": number,"food": string,"moods": (string)[],"people": number,"walk_limit_m": number
            }[]
                           },
"room_member_names":
{ Args: { "rid": string }; Returns: {
              "name": string,"user_id": string
            }[]
                           },
"room_vote_totals":
{ Args: { "rid": string }; Returns: {
              "place_id": number,"points": number
            }[]
                           },
"valid_ballot":
{ Args: { "ranking": (number)[],"rid": string }; Returns: boolean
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
            
          }
        }
} as const
