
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
            "ai_eval_runs": {
                  Row: {
                    "created_at": string,"critical_failed": number,"details": NonNullable<Json>,"failed": number,"id": string,"model": string,"organization_id": string,"passed": number,"prompt_key": string,"prompt_version": number,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"critical_failed"?: number,"details"?: NonNullable<Json>,"failed"?: number,"id"?: string,"model": string,"organization_id": string,"passed"?: number,"prompt_key": string,"prompt_version": number,"status": string
                  }
                  Update: {
                    "created_at"?: string,"critical_failed"?: number,"details"?: NonNullable<Json>,"failed"?: number,"id"?: string,"model"?: string,"organization_id"?: string,"passed"?: number,"prompt_key"?: string,"prompt_version"?: number,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_eval_runs_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_feedback": {
                  Row: {
                    "author_id": string,"correction": string | null,"created_at": string,"id": string,"message_id": string,"organization_id": string,"rating": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"correction"?: string | null,"created_at"?: string,"id"?: string,"message_id": string,"organization_id": string,"rating": string
                  }
                  Update: {
                    "author_id"?: string,"correction"?: string | null,"created_at"?: string,"id"?: string,"message_id"?: string,"organization_id"?: string,"rating"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_feedback_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_feedback_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_feedback_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_improvements": {
                  Row: {
                    "applied_ref": string | null,"content": string,"created_at": string,"decided_at": string | null,"decided_by": string | null,"decision_note": string | null,"id": string,"kind": string,"knowledge_article_id": string | null,"organization_id": string,"proposed_by": string,"review_id": string | null,"status": string,"target": NonNullable<Json>,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_ref"?: string | null,"content": string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"id"?: string,"kind": string,"knowledge_article_id"?: string | null,"organization_id": string,"proposed_by": string,"review_id"?: string | null,"status"?: string,"target"?: NonNullable<Json>,"title": string
                  }
                  Update: {
                    "applied_ref"?: string | null,"content"?: string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"id"?: string,"kind"?: string,"knowledge_article_id"?: string | null,"organization_id"?: string,"proposed_by"?: string,"review_id"?: string | null,"status"?: string,"target"?: NonNullable<Json>,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_improvements_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_improvements_knowledge_article_id_fkey"
      columns: ["knowledge_article_id"]
isOneToOne: false
      referencedRelation: "knowledge_articles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_improvements_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_improvements_proposed_by_fkey"
      columns: ["proposed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_improvements_review_id_fkey"
      columns: ["review_id"]
isOneToOne: false
      referencedRelation: "ai_response_reviews"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_model_configs": {
                  Row: {
                    "active": boolean,"id": string,"model": string,"organization_id": string,"params": NonNullable<Json>,"provider": string,"purpose": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"id"?: string,"model": string,"organization_id": string,"params"?: NonNullable<Json>,"provider": string,"purpose": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"id"?: string,"model"?: string,"organization_id"?: string,"params"?: NonNullable<Json>,"provider"?: string,"purpose"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_model_configs_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_model_configs_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_prompt_versions": {
                  Row: {
                    "activated_at": string | null,"activated_by": string | null,"activation_eval_id": string | null,"change_note": string | null,"content": string,"created_at": string,"created_by": string | null,"id": string,"key": string,"organization_id": string,"status": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activated_at"?: string | null,"activated_by"?: string | null,"activation_eval_id"?: string | null,"change_note"?: string | null,"content": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"key": string,"organization_id": string,"status"?: string,"version": number
                  }
                  Update: {
                    "activated_at"?: string | null,"activated_by"?: string | null,"activation_eval_id"?: string | null,"change_note"?: string | null,"content"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"key"?: string,"organization_id"?: string,"status"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_prompt_versions_activated_by_fkey"
      columns: ["activated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_prompt_versions_activation_eval_id_fkey"
      columns: ["activation_eval_id"]
isOneToOne: false
      referencedRelation: "ai_eval_runs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_prompt_versions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_prompt_versions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_response_reviews": {
                  Row: {
                    "conversation_id": string,"created_at": string,"id": string,"ideal_response": string | null,"issues": (string)[],"linked_documents": NonNullable<Json>,"message_id": string,"notes": string | null,"organization_id": string,"reviewer_id": string,"verdict": string
                  }
                  ComputedFields: never
                  Insert: {
                    "conversation_id": string,"created_at"?: string,"id"?: string,"ideal_response"?: string | null,"issues"?: (string)[],"linked_documents"?: NonNullable<Json>,"message_id": string,"notes"?: string | null,"organization_id": string,"reviewer_id": string,"verdict": string
                  }
                  Update: {
                    "conversation_id"?: string,"created_at"?: string,"id"?: string,"ideal_response"?: string | null,"issues"?: (string)[],"linked_documents"?: NonNullable<Json>,"message_id"?: string,"notes"?: string | null,"organization_id"?: string,"reviewer_id"?: string,"verdict"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_response_reviews_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_response_reviews_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_response_reviews_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_response_reviews_reviewer_id_fkey"
      columns: ["reviewer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_runs": {
                  Row: {
                    "conversation_id": string | null,"created_at": string,"error": string | null,"id": string,"input_tokens": number | null,"latency_ms": number | null,"message_id": string | null,"model": string | null,"organization_id": string,"outcome": string,"output_tokens": number | null,"prompt_version_id": string | null,"provider": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "conversation_id"?: string | null,"created_at"?: string,"error"?: string | null,"id"?: string,"input_tokens"?: number | null,"latency_ms"?: number | null,"message_id"?: string | null,"model"?: string | null,"organization_id": string,"outcome": string,"output_tokens"?: number | null,"prompt_version_id"?: string | null,"provider"?: string | null
                  }
                  Update: {
                    "conversation_id"?: string | null,"created_at"?: string,"error"?: string | null,"id"?: string,"input_tokens"?: number | null,"latency_ms"?: number | null,"message_id"?: string | null,"model"?: string | null,"organization_id"?: string,"outcome"?: string,"output_tokens"?: number | null,"prompt_version_id"?: string | null,"provider"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_runs_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_runs_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_runs_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_runs_prompt_version_id_fkey"
      columns: ["prompt_version_id"]
isOneToOne: false
      referencedRelation: "ai_prompt_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_suggestions": {
                  Row: {
                    "alerts": (string)[],"content": Json | null,"conversation_id": string,"created_at": string,"decided_at": string | null,"decided_by": string | null,"error": string | null,"final_text": string | null,"id": string,"model": string | null,"organization_id": string,"prompt_version_id": string | null,"ready_at": string | null,"rejection_reason": string | null,"requested_by": string | null,"status": string,"ticket_id": string | null,"trigger_message_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "alerts"?: (string)[],"content"?: Json | null,"conversation_id": string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"error"?: string | null,"final_text"?: string | null,"id"?: string,"model"?: string | null,"organization_id": string,"prompt_version_id"?: string | null,"ready_at"?: string | null,"rejection_reason"?: string | null,"requested_by"?: string | null,"status"?: string,"ticket_id"?: string | null,"trigger_message_id"?: string | null
                  }
                  Update: {
                    "alerts"?: (string)[],"content"?: Json | null,"conversation_id"?: string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"error"?: string | null,"final_text"?: string | null,"id"?: string,"model"?: string | null,"organization_id"?: string,"prompt_version_id"?: string | null,"ready_at"?: string | null,"rejection_reason"?: string | null,"requested_by"?: string | null,"status"?: string,"ticket_id"?: string | null,"trigger_message_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_suggestions_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_suggestions_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_suggestions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_suggestions_prompt_version_id_fkey"
      columns: ["prompt_version_id"]
isOneToOne: false
      referencedRelation: "ai_prompt_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_suggestions_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_suggestions_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_suggestions_trigger_message_id_fkey"
      columns: ["trigger_message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_tool_calls": {
                  Row: {
                    "created_at": string,"id": number,"input": NonNullable<Json>,"ok": boolean,"output": Json | null,"run_id": string,"tool": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"input": NonNullable<Json>,"ok": boolean,"output"?: Json | null,"run_id": string,"tool": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"input"?: NonNullable<Json>,"ok"?: boolean,"output"?: Json | null,"run_id"?: string,"tool"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_tool_calls_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "ai_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"approval_limits": {
                  Row: {
                    "created_at": string,"department_id": string | null,"id": string,"max_value_brl": number,"organization_id": string,"profile_id": string | null,"role_id": string | null,"scope": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"department_id"?: string | null,"id"?: string,"max_value_brl": number,"organization_id": string,"profile_id"?: string | null,"role_id"?: string | null,"scope": string
                  }
                  Update: {
                    "created_at"?: string,"department_id"?: string | null,"id"?: string,"max_value_brl"?: number,"organization_id"?: string,"profile_id"?: string | null,"role_id"?: string | null,"scope"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "approval_limits_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "approval_limits_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "approval_limits_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "approval_limits_role_id_fkey"
      columns: ["role_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id"]
    }
                  ]
                },"attachments": {
                  Row: {
                    "analysis_error": string | null,"analysis_status": string,"bucket": string,"checklist_item_code": string | null,"contains_sensitive": boolean,"conversation_id": string | null,"created_at": string,"description": string | null,"equipment_id": string | null,"evidence_type": string | null,"file_name": string,"id": string,"message_id": string | null,"mime_type": string,"organization_id": string,"scan_status": string,"sha256": string | null,"size_bytes": number,"source": string,"storage_path": string,"ticket_id": string | null,"upload_status": string,"uploaded_by": string | null,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "analysis_error"?: string | null,"analysis_status"?: string,"bucket"?: string,"checklist_item_code"?: string | null,"contains_sensitive"?: boolean,"conversation_id"?: string | null,"created_at"?: string,"description"?: string | null,"equipment_id"?: string | null,"evidence_type"?: string | null,"file_name": string,"id"?: string,"message_id"?: string | null,"mime_type": string,"organization_id": string,"scan_status"?: string,"sha256"?: string | null,"size_bytes": number,"source": string,"storage_path": string,"ticket_id"?: string | null,"upload_status"?: string,"uploaded_by"?: string | null,"visibility"?: string
                  }
                  Update: {
                    "analysis_error"?: string | null,"analysis_status"?: string,"bucket"?: string,"checklist_item_code"?: string | null,"contains_sensitive"?: boolean,"conversation_id"?: string | null,"created_at"?: string,"description"?: string | null,"equipment_id"?: string | null,"evidence_type"?: string | null,"file_name"?: string,"id"?: string,"message_id"?: string | null,"mime_type"?: string,"organization_id"?: string,"scan_status"?: string,"sha256"?: string | null,"size_bytes"?: number,"source"?: string,"storage_path"?: string,"ticket_id"?: string | null,"upload_status"?: string,"uploaded_by"?: string | null,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attachments_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachments_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachments_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachments_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachments_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"automation_rules": {
                  Row: {
                    "active": boolean,"code": string,"created_at": string,"id": string,"kind": string,"max_runs_per_ticket": number,"min_interval_minutes": number,"name": string,"organization_id": string,"params": NonNullable<Json>,"paused_reason": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"created_at"?: string,"id"?: string,"kind": string,"max_runs_per_ticket"?: number,"min_interval_minutes"?: number,"name": string,"organization_id": string,"params"?: NonNullable<Json>,"paused_reason"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"max_runs_per_ticket"?: number,"min_interval_minutes"?: number,"name"?: string,"organization_id"?: string,"params"?: NonNullable<Json>,"paused_reason"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "automation_rules_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_rules_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"automation_runs": {
                  Row: {
                    "created_at": string,"id": number,"idempotency_key": string,"organization_id": string,"result": NonNullable<Json>,"rule_id": string,"status": string,"ticket_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"idempotency_key": string,"organization_id": string,"result"?: NonNullable<Json>,"rule_id": string,"status": string,"ticket_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"idempotency_key"?: string,"organization_id"?: string,"result"?: NonNullable<Json>,"rule_id"?: string,"status"?: string,"ticket_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "automation_runs_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_runs_rule_id_fkey"
      columns: ["rule_id"]
isOneToOne: false
      referencedRelation: "automation_rules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_runs_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"business_calendars": {
                  Row: {
                    "created_at": string,"cutoff_time": string,"holidays": (string)[],"id": string,"is_default": boolean,"name": string,"organization_id": string,"timezone": string,"updated_at": string,"work_hours": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"cutoff_time"?: string,"holidays"?: (string)[],"id"?: string,"is_default"?: boolean,"name": string,"organization_id": string,"timezone"?: string,"updated_at"?: string,"work_hours": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"cutoff_time"?: string,"holidays"?: (string)[],"id"?: string,"is_default"?: boolean,"name"?: string,"organization_id"?: string,"timezone"?: string,"updated_at"?: string,"work_hours"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_calendars_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"checklist_results": {
                  Row: {
                    "action": string,"attachment_ids": (string)[],"executor_id": string | null,"executor_kind": string,"facts": NonNullable<Json>,"id": number,"instrument": string | null,"item_code": string,"measured_value": number | null,"next_item_code": string | null,"observation": string | null,"organization_id": string,"recorded_at": string,"result": string,"run_id": string,"unit": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"attachment_ids"?: (string)[],"executor_id"?: string | null,"executor_kind": string,"facts"?: NonNullable<Json>,"id"?: never,"instrument"?: string | null,"item_code": string,"measured_value"?: number | null,"next_item_code"?: string | null,"observation"?: string | null,"organization_id": string,"recorded_at"?: string,"result": string,"run_id": string,"unit"?: string | null
                  }
                  Update: {
                    "action"?: string,"attachment_ids"?: (string)[],"executor_id"?: string | null,"executor_kind"?: string,"facts"?: NonNullable<Json>,"id"?: never,"instrument"?: string | null,"item_code"?: string,"measured_value"?: number | null,"next_item_code"?: string | null,"observation"?: string | null,"organization_id"?: string,"recorded_at"?: string,"result"?: string,"run_id"?: string,"unit"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "checklist_results_executor_id_fkey"
      columns: ["executor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_results_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_results_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "checklist_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"checklist_runs": {
                  Row: {
                    "current_item_code": string | null,"equipment_id": string | null,"facts": NonNullable<Json>,"finished_at": string | null,"id": string,"organization_id": string,"outcome": string | null,"parent_run_id": string | null,"resolution": string | null,"started_at": string,"started_by": string | null,"started_by_kind": string,"status": string,"ticket_id": string,"updated_at": string,"version_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "current_item_code"?: string | null,"equipment_id"?: string | null,"facts"?: NonNullable<Json>,"finished_at"?: string | null,"id"?: string,"organization_id": string,"outcome"?: string | null,"parent_run_id"?: string | null,"resolution"?: string | null,"started_at"?: string,"started_by"?: string | null,"started_by_kind": string,"status"?: string,"ticket_id": string,"updated_at"?: string,"version_id": string
                  }
                  Update: {
                    "current_item_code"?: string | null,"equipment_id"?: string | null,"facts"?: NonNullable<Json>,"finished_at"?: string | null,"id"?: string,"organization_id"?: string,"outcome"?: string | null,"parent_run_id"?: string | null,"resolution"?: string | null,"started_at"?: string,"started_by"?: string | null,"started_by_kind"?: string,"status"?: string,"ticket_id"?: string,"updated_at"?: string,"version_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "checklist_runs_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_runs_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_runs_parent_run_id_fkey"
      columns: ["parent_run_id"]
isOneToOne: false
      referencedRelation: "checklist_runs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_runs_started_by_fkey"
      columns: ["started_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_runs_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_runs_version_id_fkey"
      columns: ["version_id"]
isOneToOne: false
      referencedRelation: "checklist_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"checklist_templates": {
                  Row: {
                    "active": boolean,"code": string,"created_at": string,"created_by": string | null,"family": (string)[],"id": string,"name": string,"organization_id": string,"symptom_tags": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"created_at"?: string,"created_by"?: string | null,"family"?: (string)[],"id"?: string,"name": string,"organization_id": string,"symptom_tags"?: (string)[]
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"created_at"?: string,"created_by"?: string | null,"family"?: (string)[],"id"?: string,"name"?: string,"organization_id"?: string,"symptom_tags"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "checklist_templates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_templates_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"checklist_versions": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"change_note": string | null,"created_at": string,"created_by": string | null,"definition": NonNullable<Json>,"id": string,"organization_id": string,"status": string,"template_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"change_note"?: string | null,"created_at"?: string,"created_by"?: string | null,"definition": NonNullable<Json>,"id"?: string,"organization_id": string,"status"?: string,"template_id": string,"version": number
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"change_note"?: string | null,"created_at"?: string,"created_by"?: string | null,"definition"?: NonNullable<Json>,"id"?: string,"organization_id"?: string,"status"?: string,"template_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "checklist_versions_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_versions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_versions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checklist_versions_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "checklist_templates"
      referencedColumns: ["id"]
    }
                  ]
                },"commissioning_items": {
                  Row: {
                    "code": string,"commissioning_id": string,"evidence_ids": (string)[],"measured_value": number | null,"note": string | null,"position": number,"recorded_at": string | null,"recorded_by": string | null,"requires_evidence": boolean,"result": string,"title": string,"unit": string | null,"value_text": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"commissioning_id": string,"evidence_ids"?: (string)[],"measured_value"?: number | null,"note"?: string | null,"position": number,"recorded_at"?: string | null,"recorded_by"?: string | null,"requires_evidence"?: boolean,"result"?: string,"title": string,"unit"?: string | null,"value_text"?: string | null
                  }
                  Update: {
                    "code"?: string,"commissioning_id"?: string,"evidence_ids"?: (string)[],"measured_value"?: number | null,"note"?: string | null,"position"?: number,"recorded_at"?: string | null,"recorded_by"?: string | null,"requires_evidence"?: boolean,"result"?: string,"title"?: string,"unit"?: string | null,"value_text"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "commissioning_items_commissioning_id_fkey"
      columns: ["commissioning_id"]
isOneToOne: false
      referencedRelation: "commissionings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "commissioning_items_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"commissionings": {
                  Row: {
                    "accepted_at": string | null,"accepted_by_name": string | null,"accepted_channel": string | null,"accepted_document_partial": string | null,"accepted_ip": string | null,"accepted_report_sha256": string | null,"accepted_user_agent": string | null,"cancel_reason": string | null,"created_at": string,"equipment_id": string,"firmware": string | null,"id": string,"ocpp_id": string | null,"organization_id": string,"performed_at": string | null,"refusal_reason": string | null,"report_id": string | null,"result": string | null,"site": NonNullable<Json>,"started_by": string,"status": string,"technician_id": string,"ticket_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by_name"?: string | null,"accepted_channel"?: string | null,"accepted_document_partial"?: string | null,"accepted_ip"?: string | null,"accepted_report_sha256"?: string | null,"accepted_user_agent"?: string | null,"cancel_reason"?: string | null,"created_at"?: string,"equipment_id": string,"firmware"?: string | null,"id"?: string,"ocpp_id"?: string | null,"organization_id": string,"performed_at"?: string | null,"refusal_reason"?: string | null,"report_id"?: string | null,"result"?: string | null,"site"?: NonNullable<Json>,"started_by": string,"status"?: string,"technician_id": string,"ticket_id": string,"updated_at"?: string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by_name"?: string | null,"accepted_channel"?: string | null,"accepted_document_partial"?: string | null,"accepted_ip"?: string | null,"accepted_report_sha256"?: string | null,"accepted_user_agent"?: string | null,"cancel_reason"?: string | null,"created_at"?: string,"equipment_id"?: string,"firmware"?: string | null,"id"?: string,"ocpp_id"?: string | null,"organization_id"?: string,"performed_at"?: string | null,"refusal_reason"?: string | null,"report_id"?: string | null,"result"?: string | null,"site"?: NonNullable<Json>,"started_by"?: string,"status"?: string,"technician_id"?: string,"ticket_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "commissionings_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "commissionings_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "commissionings_report_id_fkey"
      columns: ["report_id"]
isOneToOne: false
      referencedRelation: "reports"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "commissionings_started_by_fkey"
      columns: ["started_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "commissionings_technician_id_fkey"
      columns: ["technician_id"]
isOneToOne: false
      referencedRelation: "technicians"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "commissionings_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"consents": {
                  Row: {
                    "contact_id": string,"evidence": NonNullable<Json>,"granted_at": string,"id": string,"organization_id": string,"purpose": string,"revoked_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_id": string,"evidence"?: NonNullable<Json>,"granted_at"?: string,"id"?: string,"organization_id": string,"purpose": string,"revoked_at"?: string | null
                  }
                  Update: {
                    "contact_id"?: string,"evidence"?: NonNullable<Json>,"granted_at"?: string,"id"?: string,"organization_id"?: string,"purpose"?: string,"revoked_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "consents_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "customer_contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consents_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"conversation_control_events": {
                  Row: {
                    "actor_id": string | null,"actor_kind": string,"at": string,"control_version": number,"conversation_id": string,"from_mode": string,"id": number,"organization_id": string,"reason": string | null,"to_mode": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"actor_kind": string,"at"?: string,"control_version": number,"conversation_id": string,"from_mode": string,"id"?: never,"organization_id": string,"reason"?: string | null,"to_mode": string
                  }
                  Update: {
                    "actor_id"?: string | null,"actor_kind"?: string,"at"?: string,"control_version"?: number,"conversation_id"?: string,"from_mode"?: string,"id"?: never,"organization_id"?: string,"reason"?: string | null,"to_mode"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversation_control_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversation_control_events_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversation_control_events_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "channel": string,"contact_id": string | null,"control_changed_at": string,"control_mode": string,"control_owner_id": string | null,"control_version": number,"created_at": string,"current_ticket_id": string | null,"customer_id": string | null,"display_name": string | null,"external_ref": string,"id": string,"identity_expires_at": string | null,"identity_level": number,"last_inbound_at": string | null,"last_message_at": string | null,"last_message_preview": string | null,"needs_human": boolean,"organization_id": string,"risk_flag": boolean,"status": string,"unread_count": number,"updated_at": string,"window_expires_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": string,"contact_id"?: string | null,"control_changed_at"?: string,"control_mode"?: string,"control_owner_id"?: string | null,"control_version"?: number,"created_at"?: string,"current_ticket_id"?: string | null,"customer_id"?: string | null,"display_name"?: string | null,"external_ref": string,"id"?: string,"identity_expires_at"?: string | null,"identity_level"?: number,"last_inbound_at"?: string | null,"last_message_at"?: string | null,"last_message_preview"?: string | null,"needs_human"?: boolean,"organization_id": string,"risk_flag"?: boolean,"status"?: string,"unread_count"?: number,"updated_at"?: string,"window_expires_at"?: string | null
                  }
                  Update: {
                    "channel"?: string,"contact_id"?: string | null,"control_changed_at"?: string,"control_mode"?: string,"control_owner_id"?: string | null,"control_version"?: number,"created_at"?: string,"current_ticket_id"?: string | null,"customer_id"?: string | null,"display_name"?: string | null,"external_ref"?: string,"id"?: string,"identity_expires_at"?: string | null,"identity_level"?: number,"last_inbound_at"?: string | null,"last_message_at"?: string | null,"last_message_preview"?: string | null,"needs_human"?: boolean,"organization_id"?: string,"risk_flag"?: boolean,"status"?: string,"unread_count"?: number,"updated_at"?: string,"window_expires_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "customer_contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_control_owner_id_fkey"
      columns: ["control_owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_current_ticket_id_fkey"
      columns: ["current_ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"customer_contacts": {
                  Row: {
                    "created_at": string,"customer_id": string,"email": string | null,"id": string,"is_primary": boolean,"name": string,"organization_id": string,"phone_e164": string | null,"role": string | null,"updated_at": string,"whatsapp_opt_in_at": string | null,"whatsapp_opt_out_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"customer_id": string,"email"?: string | null,"id"?: string,"is_primary"?: boolean,"name": string,"organization_id": string,"phone_e164"?: string | null,"role"?: string | null,"updated_at"?: string,"whatsapp_opt_in_at"?: string | null,"whatsapp_opt_out_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"customer_id"?: string,"email"?: string | null,"id"?: string,"is_primary"?: boolean,"name"?: string,"organization_id"?: string,"phone_e164"?: string | null,"role"?: string | null,"updated_at"?: string,"whatsapp_opt_in_at"?: string | null,"whatsapp_opt_out_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_contacts_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_contacts_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"customer_feedback": {
                  Row: {
                    "channel": string,"comment": string | null,"created_at": string,"id": string,"organization_id": string,"recorded_by": string | null,"respondent_id": string | null,"score": number,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": string,"comment"?: string | null,"created_at"?: string,"id"?: string,"organization_id": string,"recorded_by"?: string | null,"respondent_id"?: string | null,"score": number,"ticket_id": string
                  }
                  Update: {
                    "channel"?: string,"comment"?: string | null,"created_at"?: string,"id"?: string,"organization_id"?: string,"recorded_by"?: string | null,"respondent_id"?: string | null,"score"?: number,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_feedback_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_feedback_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_feedback_respondent_id_fkey"
      columns: ["respondent_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_feedback_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: true
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"customer_memberships": {
                  Row: {
                    "access_level": string,"created_at": string,"customer_id": string,"profile_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access_level"?: string,"created_at"?: string,"customer_id": string,"profile_id": string
                  }
                  Update: {
                    "access_level"?: string,"created_at"?: string,"customer_id"?: string,"profile_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_memberships_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_memberships_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "archived_at": string | null,"city": string | null,"consumer_relationship": string,"created_at": string,"created_by": string | null,"document_hash": string | null,"document_last4": string | null,"id": string,"legal_name": string,"notes": string | null,"organization_id": string,"segment": string | null,"state": string | null,"trade_name": string | null,"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"city"?: string | null,"consumer_relationship"?: string,"created_at"?: string,"created_by"?: string | null,"document_hash"?: string | null,"document_last4"?: string | null,"id"?: string,"legal_name": string,"notes"?: string | null,"organization_id": string,"segment"?: string | null,"state"?: string | null,"trade_name"?: string | null,"type": string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"city"?: string | null,"consumer_relationship"?: string,"created_at"?: string,"created_by"?: string | null,"document_hash"?: string | null,"document_last4"?: string | null,"id"?: string,"legal_name"?: string,"notes"?: string | null,"organization_id"?: string,"segment"?: string | null,"state"?: string | null,"trade_name"?: string | null,"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customers_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"decision_messages": {
                  Row: {
                    "alerts": (string)[],"created_at": string,"decision_id": string,"draft": string,"edited": boolean | null,"error": string | null,"final_text": string | null,"handled_at": string | null,"handled_by": string | null,"id": string,"message_id": string | null,"model": string | null,"organization_id": string,"source": string,"status": string,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alerts"?: (string)[],"created_at"?: string,"decision_id": string,"draft": string,"edited"?: boolean | null,"error"?: string | null,"final_text"?: string | null,"handled_at"?: string | null,"handled_by"?: string | null,"id"?: string,"message_id"?: string | null,"model"?: string | null,"organization_id": string,"source"?: string,"status"?: string,"ticket_id": string
                  }
                  Update: {
                    "alerts"?: (string)[],"created_at"?: string,"decision_id"?: string,"draft"?: string,"edited"?: boolean | null,"error"?: string | null,"final_text"?: string | null,"handled_at"?: string | null,"handled_by"?: string | null,"id"?: string,"message_id"?: string | null,"model"?: string | null,"organization_id"?: string,"source"?: string,"status"?: string,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "decision_messages_decision_id_fkey"
      columns: ["decision_id"]
isOneToOne: true
      referencedRelation: "decisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "decision_messages_handled_by_fkey"
      columns: ["handled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "decision_messages_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "decision_messages_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "decision_messages_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"decisions": {
                  Row: {
                    "aal": string,"approval_limit_id": string | null,"author_id": string,"decided_at": string,"id": string,"justification": string,"kind": string,"limit_brl": number | null,"organization_id": string,"scope": string | null,"technical_review_id": string | null,"ticket_id": string,"value_brl": number,"warranty_claim_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aal": string,"approval_limit_id"?: string | null,"author_id": string,"decided_at"?: string,"id"?: string,"justification": string,"kind": string,"limit_brl"?: number | null,"organization_id": string,"scope"?: string | null,"technical_review_id"?: string | null,"ticket_id": string,"value_brl"?: number,"warranty_claim_id"?: string | null
                  }
                  Update: {
                    "aal"?: string,"approval_limit_id"?: string | null,"author_id"?: string,"decided_at"?: string,"id"?: string,"justification"?: string,"kind"?: string,"limit_brl"?: number | null,"organization_id"?: string,"scope"?: string | null,"technical_review_id"?: string | null,"ticket_id"?: string,"value_brl"?: number,"warranty_claim_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "decisions_approval_limit_id_fkey"
      columns: ["approval_limit_id"]
isOneToOne: false
      referencedRelation: "approval_limits"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "decisions_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "decisions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "decisions_technical_review_id_fkey"
      columns: ["technical_review_id"]
isOneToOne: false
      referencedRelation: "technical_reviews"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "decisions_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "decisions_warranty_claim_id_fkey"
      columns: ["warranty_claim_id"]
isOneToOne: false
      referencedRelation: "warranty_claims"
      referencedColumns: ["id"]
    }
                  ]
                },"departments": {
                  Row: {
                    "active": boolean,"code": string,"created_at": string,"escalation_chain": (string)[],"id": string,"name": string,"organization_id": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"created_at"?: string,"escalation_chain"?: (string)[],"id"?: string,"name": string,"organization_id": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"created_at"?: string,"escalation_chain"?: (string)[],"id"?: string,"name"?: string,"organization_id"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "departments_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"diagnoses": {
                  Row: {
                    "author_id": string | null,"author_kind": string,"based_on": NonNullable<Json>,"category": string,"created_at": string,"hypotheses": NonNullable<Json>,"id": string,"model": string | null,"next_step": string | null,"organization_id": string,"preliminary": boolean,"revision": number,"summary": string,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"author_kind": string,"based_on"?: NonNullable<Json>,"category": string,"created_at"?: string,"hypotheses"?: NonNullable<Json>,"id"?: string,"model"?: string | null,"next_step"?: string | null,"organization_id": string,"preliminary"?: boolean,"revision": number,"summary": string,"ticket_id": string
                  }
                  Update: {
                    "author_id"?: string | null,"author_kind"?: string,"based_on"?: NonNullable<Json>,"category"?: string,"created_at"?: string,"hypotheses"?: NonNullable<Json>,"id"?: string,"model"?: string | null,"next_step"?: string | null,"organization_id"?: string,"preliminary"?: boolean,"revision"?: number,"summary"?: string,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "diagnoses_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diagnoses_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diagnoses_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"document_chunks": {
                  Row: {
                    "chunk_index": number,"content": string,"content_tsv": unknown,"embedding": string | null,"embedding_model": string | null,"id": string,"organization_id": string,"page_from": number,"page_to": number,"section_path": (string)[],"token_estimate": number,"version_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chunk_index": number,"content": string,"content_tsv"?: never,"embedding"?: string | null,"embedding_model"?: string | null,"id"?: string,"organization_id": string,"page_from": number,"page_to": number,"section_path"?: (string)[],"token_estimate": number,"version_id": string
                  }
                  Update: {
                    "chunk_index"?: number,"content"?: string,"content_tsv"?: never,"embedding"?: string | null,"embedding_model"?: string | null,"id"?: string,"organization_id"?: string,"page_from"?: number,"page_to"?: number,"section_path"?: (string)[],"token_estimate"?: number,"version_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_chunks_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_chunks_version_id_fkey"
      columns: ["version_id"]
isOneToOne: false
      referencedRelation: "document_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"document_discrepancies": {
                  Row: {
                    "created_at": string,"created_by": string | null,"description": string,"expected_value": string | null,"field": string,"found_value": string | null,"id": string,"model_id": string | null,"organization_id": string,"origin": string,"page": number | null,"resolution": string | null,"resolved_at": string | null,"resolved_by": string | null,"status": string,"version_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"description": string,"expected_value"?: string | null,"field": string,"found_value"?: string | null,"id"?: string,"model_id"?: string | null,"organization_id": string,"origin"?: string,"page"?: number | null,"resolution"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"version_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"description"?: string,"expected_value"?: string | null,"field"?: string,"found_value"?: string | null,"id"?: string,"model_id"?: string | null,"organization_id"?: string,"origin"?: string,"page"?: number | null,"resolution"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"version_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_discrepancies_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_discrepancies_model_id_fkey"
      columns: ["model_id"]
isOneToOne: false
      referencedRelation: "product_models"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_discrepancies_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_discrepancies_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_discrepancies_version_id_fkey"
      columns: ["version_id"]
isOneToOne: false
      referencedRelation: "document_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"document_models": {
                  Row: {
                    "document_id": string,"model_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "document_id": string,"model_id": string
                  }
                  Update: {
                    "document_id"?: string,"model_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_models_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_models_model_id_fkey"
      columns: ["model_id"]
isOneToOne: false
      referencedRelation: "product_models"
      referencedColumns: ["id"]
    }
                  ]
                },"document_pages": {
                  Row: {
                    "content": string,"has_text": boolean,"page_number": number,"version_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content"?: string,"has_text": boolean,"page_number": number,"version_id": string
                  }
                  Update: {
                    "content"?: string,"has_text"?: boolean,"page_number"?: number,"version_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_pages_version_id_fkey"
      columns: ["version_id"]
isOneToOne: false
      referencedRelation: "document_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"document_versions": {
                  Row: {
                    "approval_note": string | null,"approval_status": string,"approved_at": string | null,"approved_by": string | null,"created_at": string,"document_id": string,"embedding_status": string,"file_name": string,"firmware_range": string | null,"id": string,"mime_type": string,"organization_id": string,"page_count": number | null,"pages_without_text": number,"processing_error": string | null,"processing_status": string,"sha256": string,"size_bytes": number,"storage_path": string,"updated_at": string,"upload_status": string,"uploaded_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approval_note"?: string | null,"approval_status"?: string,"approved_at"?: string | null,"approved_by"?: string | null,"created_at"?: string,"document_id": string,"embedding_status"?: string,"file_name": string,"firmware_range"?: string | null,"id"?: string,"mime_type": string,"organization_id": string,"page_count"?: number | null,"pages_without_text"?: number,"processing_error"?: string | null,"processing_status"?: string,"sha256": string,"size_bytes": number,"storage_path": string,"updated_at"?: string,"upload_status"?: string,"uploaded_by"?: string | null,"version": number
                  }
                  Update: {
                    "approval_note"?: string | null,"approval_status"?: string,"approved_at"?: string | null,"approved_by"?: string | null,"created_at"?: string,"document_id"?: string,"embedding_status"?: string,"file_name"?: string,"firmware_range"?: string | null,"id"?: string,"mime_type"?: string,"organization_id"?: string,"page_count"?: number | null,"pages_without_text"?: number,"processing_error"?: string | null,"processing_status"?: string,"sha256"?: string,"size_bytes"?: number,"storage_path"?: string,"updated_at"?: string,"upload_status"?: string,"uploaded_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_versions_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_versions_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_versions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_versions_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "archived_at": string | null,"audience": string,"created_at": string,"created_by": string | null,"department_id": string | null,"doc_type": string,"family": string | null,"id": string,"language": string,"manufacturer_id": string | null,"notes": string | null,"organization_id": string,"power_range": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"audience"?: string,"created_at"?: string,"created_by"?: string | null,"department_id"?: string | null,"doc_type": string,"family"?: string | null,"id"?: string,"language"?: string,"manufacturer_id"?: string | null,"notes"?: string | null,"organization_id": string,"power_range"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"audience"?: string,"created_at"?: string,"created_by"?: string | null,"department_id"?: string | null,"doc_type"?: string,"family"?: string | null,"id"?: string,"language"?: string,"manufacturer_id"?: string | null,"notes"?: string | null,"organization_id"?: string,"power_range"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_manufacturer_id_fkey"
      columns: ["manufacturer_id"]
isOneToOne: false
      referencedRelation: "manufacturers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"equipment": {
                  Row: {
                    "component_role": string | null,"created_at": string,"created_by": string | null,"current_customer_id": string | null,"firmware_version": string | null,"id": string,"installed_at": string | null,"lot": string | null,"model_id": string,"notes": string | null,"ocpp_charge_point_id": string | null,"organization_id": string,"parent_equipment_id": string | null,"serial_number": string,"site_address": NonNullable<Json>,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "component_role"?: string | null,"created_at"?: string,"created_by"?: string | null,"current_customer_id"?: string | null,"firmware_version"?: string | null,"id"?: string,"installed_at"?: string | null,"lot"?: string | null,"model_id": string,"notes"?: string | null,"ocpp_charge_point_id"?: string | null,"organization_id": string,"parent_equipment_id"?: string | null,"serial_number": string,"site_address"?: NonNullable<Json>,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "component_role"?: string | null,"created_at"?: string,"created_by"?: string | null,"current_customer_id"?: string | null,"firmware_version"?: string | null,"id"?: string,"installed_at"?: string | null,"lot"?: string | null,"model_id"?: string,"notes"?: string | null,"ocpp_charge_point_id"?: string | null,"organization_id"?: string,"parent_equipment_id"?: string | null,"serial_number"?: string,"site_address"?: NonNullable<Json>,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "equipment_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_current_customer_id_fkey"
      columns: ["current_customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_model_id_fkey"
      columns: ["model_id"]
isOneToOne: false
      referencedRelation: "product_models"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_parent_equipment_id_fkey"
      columns: ["parent_equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    }
                  ]
                },"equipment_assignments": {
                  Row: {
                    "created_at": string,"created_by": string | null,"customer_id": string,"equipment_id": string,"id": string,"organization_id": string,"reason": string,"valid_from": string,"valid_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"customer_id": string,"equipment_id": string,"id"?: string,"organization_id": string,"reason": string,"valid_from"?: string,"valid_to"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"customer_id"?: string,"equipment_id"?: string,"id"?: string,"organization_id"?: string,"reason"?: string,"valid_from"?: string,"valid_to"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "equipment_assignments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_assignments_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_assignments_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_assignments_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"equipment_firmware_history": {
                  Row: {
                    "equipment_id": string,"firmware_version": string,"id": string,"observed_at": string,"organization_id": string,"recorded_by": string | null,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "equipment_id": string,"firmware_version": string,"id"?: string,"observed_at"?: string,"organization_id": string,"recorded_by"?: string | null,"source"?: string
                  }
                  Update: {
                    "equipment_id"?: string,"firmware_version"?: string,"id"?: string,"observed_at"?: string,"organization_id"?: string,"recorded_by"?: string | null,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "equipment_firmware_history_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_firmware_history_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_firmware_history_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"evidence_requests": {
                  Row: {
                    "closed_at": string | null,"created_at": string,"evidence_type": string,"fulfilled_attachment_id": string | null,"id": string,"item_code": string | null,"organization_id": string,"reason": string,"requested_by": string | null,"requested_by_kind": string,"run_id": string | null,"status": string,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "closed_at"?: string | null,"created_at"?: string,"evidence_type": string,"fulfilled_attachment_id"?: string | null,"id"?: string,"item_code"?: string | null,"organization_id": string,"reason": string,"requested_by"?: string | null,"requested_by_kind": string,"run_id"?: string | null,"status"?: string,"ticket_id": string
                  }
                  Update: {
                    "closed_at"?: string | null,"created_at"?: string,"evidence_type"?: string,"fulfilled_attachment_id"?: string | null,"id"?: string,"item_code"?: string | null,"organization_id"?: string,"reason"?: string,"requested_by"?: string | null,"requested_by_kind"?: string,"run_id"?: string | null,"status"?: string,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "evidence_requests_evidence_type_fkey"
      columns: ["evidence_type"]
isOneToOne: false
      referencedRelation: "evidence_types"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "evidence_requests_fulfilled_attachment_id_fkey"
      columns: ["fulfilled_attachment_id"]
isOneToOne: false
      referencedRelation: "attachments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "evidence_requests_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "evidence_requests_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "evidence_requests_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "checklist_runs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "evidence_requests_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"evidence_reviews": {
                  Row: {
                    "attachment_id": string,"confidence": string,"confirmed": boolean,"contains_credential": boolean,"created_at": string,"detected_type": string | null,"extracted_fields": NonNullable<Json>,"id": string,"legibility": string,"matches_registry": NonNullable<Json>,"model": string | null,"organization_id": string,"request_more": string | null,"reviewer_id": string | null,"reviewer_kind": string,"supersedes_id": string | null,"uncertainties": (string)[],"visible_risks": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "attachment_id": string,"confidence": string,"confirmed"?: boolean,"contains_credential"?: boolean,"created_at"?: string,"detected_type"?: string | null,"extracted_fields"?: NonNullable<Json>,"id"?: string,"legibility": string,"matches_registry"?: NonNullable<Json>,"model"?: string | null,"organization_id": string,"request_more"?: string | null,"reviewer_id"?: string | null,"reviewer_kind": string,"supersedes_id"?: string | null,"uncertainties"?: (string)[],"visible_risks"?: (string)[]
                  }
                  Update: {
                    "attachment_id"?: string,"confidence"?: string,"confirmed"?: boolean,"contains_credential"?: boolean,"created_at"?: string,"detected_type"?: string | null,"extracted_fields"?: NonNullable<Json>,"id"?: string,"legibility"?: string,"matches_registry"?: NonNullable<Json>,"model"?: string | null,"organization_id"?: string,"request_more"?: string | null,"reviewer_id"?: string | null,"reviewer_kind"?: string,"supersedes_id"?: string | null,"uncertainties"?: (string)[],"visible_risks"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "evidence_reviews_attachment_id_fkey"
      columns: ["attachment_id"]
isOneToOne: false
      referencedRelation: "attachments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "evidence_reviews_detected_type_fkey"
      columns: ["detected_type"]
isOneToOne: false
      referencedRelation: "evidence_types"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "evidence_reviews_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "evidence_reviews_reviewer_id_fkey"
      columns: ["reviewer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "evidence_reviews_supersedes_id_fkey"
      columns: ["supersedes_id"]
isOneToOne: false
      referencedRelation: "evidence_reviews"
      referencedColumns: ["id"]
    }
                  ]
                },"evidence_types": {
                  Row: {
                    "code": string,"guidance": string | null,"name": string,"professional_only": boolean,"provided_by": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"guidance"?: string | null,"name": string,"professional_only"?: boolean,"provided_by": (string)[]
                  }
                  Update: {
                    "code"?: string,"guidance"?: string | null,"name"?: string,"professional_only"?: boolean,"provided_by"?: (string)[]
                  }
                  Relationships: [
                    
                  ]
                },"field_cases": {
                  Row: {
                    "applicability": string,"article_id": string | null,"created_at": string,"created_by": string | null,"deidentified": boolean,"family": string | null,"firmware": string | null,"hypothesis": string | null,"id": string,"model_id": string | null,"occurred_on": string | null,"organization_id": string,"outcome": string | null,"summary": string,"ticket_id": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "applicability"?: string,"article_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"deidentified"?: boolean,"family"?: string | null,"firmware"?: string | null,"hypothesis"?: string | null,"id"?: string,"model_id"?: string | null,"occurred_on"?: string | null,"organization_id": string,"outcome"?: string | null,"summary": string,"ticket_id"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "applicability"?: string,"article_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"deidentified"?: boolean,"family"?: string | null,"firmware"?: string | null,"hypothesis"?: string | null,"id"?: string,"model_id"?: string | null,"occurred_on"?: string | null,"organization_id"?: string,"outcome"?: string | null,"summary"?: string,"ticket_id"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "field_cases_article_id_fkey"
      columns: ["article_id"]
isOneToOne: false
      referencedRelation: "knowledge_articles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "field_cases_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "field_cases_model_id_fkey"
      columns: ["model_id"]
isOneToOne: false
      referencedRelation: "product_models"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "field_cases_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "field_cases_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"file_scans": {
                  Row: {
                    "attachment_id": string,"checks": NonNullable<Json>,"created_at": string,"duration_ms": number | null,"engine": string,"engine_version": string | null,"id": number,"organization_id": string,"real_mime": string | null,"sha256": string | null,"size_bytes": number | null,"threats": (string)[],"verdict": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attachment_id": string,"checks"?: NonNullable<Json>,"created_at"?: string,"duration_ms"?: number | null,"engine": string,"engine_version"?: string | null,"id"?: never,"organization_id": string,"real_mime"?: string | null,"sha256"?: string | null,"size_bytes"?: number | null,"threats"?: (string)[],"verdict": string
                  }
                  Update: {
                    "attachment_id"?: string,"checks"?: NonNullable<Json>,"created_at"?: string,"duration_ms"?: number | null,"engine"?: string,"engine_version"?: string | null,"id"?: never,"organization_id"?: string,"real_mime"?: string | null,"sha256"?: string | null,"size_bytes"?: number | null,"threats"?: (string)[],"verdict"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "file_scans_attachment_id_fkey"
      columns: ["attachment_id"]
isOneToOne: false
      referencedRelation: "attachments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "file_scans_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"integrations": {
                  Row: {
                    "details": NonNullable<Json>,"id": string,"kind": string,"last_check_at": string | null,"last_error": string | null,"organization_id": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "details"?: NonNullable<Json>,"id"?: string,"kind": string,"last_check_at"?: string | null,"last_error"?: string | null,"organization_id": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "details"?: NonNullable<Json>,"id"?: string,"kind"?: string,"last_check_at"?: string | null,"last_error"?: string | null,"organization_id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integrations_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"jobs": {
                  Row: {
                    "attempts": number,"created_at": string,"finished_at": string | null,"id": string,"idempotency_key": string,"last_error": string | null,"max_attempts": number,"msg_id": number | null,"organization_id": string | null,"payload": NonNullable<Json>,"queue": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"finished_at"?: string | null,"id"?: string,"idempotency_key": string,"last_error"?: string | null,"max_attempts"?: number,"msg_id"?: number | null,"organization_id"?: string | null,"payload": NonNullable<Json>,"queue": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"finished_at"?: string | null,"id"?: string,"idempotency_key"?: string,"last_error"?: string | null,"max_attempts"?: number,"msg_id"?: number | null,"organization_id"?: string | null,"payload"?: NonNullable<Json>,"queue"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "jobs_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"knowledge_articles": {
                  Row: {
                    "audience": string,"created_at": string,"created_by": string | null,"current_version": number,"department_id": string | null,"family": string | null,"id": string,"kind": string,"model_ids": (string)[],"organization_id": string,"published_at": string | null,"published_by": string | null,"published_version": number | null,"slug": string,"status": string,"unpublished_reason": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "audience"?: string,"created_at"?: string,"created_by"?: string | null,"current_version"?: number,"department_id"?: string | null,"family"?: string | null,"id"?: string,"kind"?: string,"model_ids"?: (string)[],"organization_id": string,"published_at"?: string | null,"published_by"?: string | null,"published_version"?: number | null,"slug": string,"status"?: string,"unpublished_reason"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "audience"?: string,"created_at"?: string,"created_by"?: string | null,"current_version"?: number,"department_id"?: string | null,"family"?: string | null,"id"?: string,"kind"?: string,"model_ids"?: (string)[],"organization_id"?: string,"published_at"?: string | null,"published_by"?: string | null,"published_version"?: number | null,"slug"?: string,"status"?: string,"unpublished_reason"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "knowledge_articles_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "knowledge_articles_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "knowledge_articles_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "knowledge_articles_published_by_fkey"
      columns: ["published_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"knowledge_versions": {
                  Row: {
                    "article_id": string,"author_id": string | null,"body_md": string,"change_note": string | null,"content_tsv": unknown,"created_at": string,"id": string,"organization_id": string,"sources": NonNullable<Json>,"structured": NonNullable<Json>,"title": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "article_id": string,"author_id"?: string | null,"body_md": string,"change_note"?: string | null,"content_tsv"?: never,"created_at"?: string,"id"?: string,"organization_id": string,"sources"?: NonNullable<Json>,"structured"?: NonNullable<Json>,"title": string,"version": number
                  }
                  Update: {
                    "article_id"?: string,"author_id"?: string | null,"body_md"?: string,"change_note"?: string | null,"content_tsv"?: never,"created_at"?: string,"id"?: string,"organization_id"?: string,"sources"?: NonNullable<Json>,"structured"?: NonNullable<Json>,"title"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "knowledge_versions_article_id_fkey"
      columns: ["article_id"]
isOneToOne: false
      referencedRelation: "knowledge_articles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "knowledge_versions_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "knowledge_versions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"maintenance_plans": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"code": string,"created_at": string,"created_by": string | null,"family": string | null,"id": string,"model_id": string | null,"name": string,"notify_days_before": number,"organization_id": string,"periodicity_days": number | null,"source_document_version_id": string | null,"source_page": number | null,"status": string,"tasks": NonNullable<Json>,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"code": string,"created_at"?: string,"created_by"?: string | null,"family"?: string | null,"id"?: string,"model_id"?: string | null,"name": string,"notify_days_before"?: number,"organization_id": string,"periodicity_days"?: number | null,"source_document_version_id"?: string | null,"source_page"?: number | null,"status"?: string,"tasks": NonNullable<Json>,"version"?: number
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"code"?: string,"created_at"?: string,"created_by"?: string | null,"family"?: string | null,"id"?: string,"model_id"?: string | null,"name"?: string,"notify_days_before"?: number,"organization_id"?: string,"periodicity_days"?: number | null,"source_document_version_id"?: string | null,"source_page"?: number | null,"status"?: string,"tasks"?: NonNullable<Json>,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_plans_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_plans_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_plans_model_id_fkey"
      columns: ["model_id"]
isOneToOne: false
      referencedRelation: "product_models"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_plans_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_plans_source_document_version_id_fkey"
      columns: ["source_document_version_id"]
isOneToOne: false
      referencedRelation: "document_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"maintenance_records": {
                  Row: {
                    "created_at": string,"equipment_id": string,"id": string,"notes": string | null,"organization_id": string,"performed_at": string,"plan_id": string | null,"recorded_by": string,"schedule_id": string | null,"tasks": NonNullable<Json>,"technician_id": string | null,"ticket_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"equipment_id": string,"id"?: string,"notes"?: string | null,"organization_id": string,"performed_at": string,"plan_id"?: string | null,"recorded_by": string,"schedule_id"?: string | null,"tasks"?: NonNullable<Json>,"technician_id"?: string | null,"ticket_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"equipment_id"?: string,"id"?: string,"notes"?: string | null,"organization_id"?: string,"performed_at"?: string,"plan_id"?: string | null,"recorded_by"?: string,"schedule_id"?: string | null,"tasks"?: NonNullable<Json>,"technician_id"?: string | null,"ticket_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_records_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_records_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_records_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "maintenance_plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_records_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_records_schedule_fk"
      columns: ["schedule_id"]
isOneToOne: false
      referencedRelation: "maintenance_schedule"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_records_technician_id_fkey"
      columns: ["technician_id"]
isOneToOne: false
      referencedRelation: "technicians"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_records_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"maintenance_schedule": {
                  Row: {
                    "cancel_reason": string | null,"created_at": string,"due_on": string,"equipment_id": string,"id": string,"notified_at": string | null,"organization_id": string,"overdue_notified_at": string | null,"plan_id": string,"record_id": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"created_at"?: string,"due_on": string,"equipment_id": string,"id"?: string,"notified_at"?: string | null,"organization_id": string,"overdue_notified_at"?: string | null,"plan_id": string,"record_id"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"created_at"?: string,"due_on"?: string,"equipment_id"?: string,"id"?: string,"notified_at"?: string | null,"organization_id"?: string,"overdue_notified_at"?: string | null,"plan_id"?: string,"record_id"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_schedule_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_schedule_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_schedule_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "maintenance_plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_schedule_record_id_fkey"
      columns: ["record_id"]
isOneToOne: false
      referencedRelation: "maintenance_records"
      referencedColumns: ["id"]
    }
                  ]
                },"manufacturers": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"organization_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"organization_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"organization_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "manufacturers_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"membership_departments": {
                  Row: {
                    "department_id": string,"membership_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "department_id": string,"membership_id": string
                  }
                  Update: {
                    "department_id"?: string,"membership_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "membership_departments_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "membership_departments_membership_id_fkey"
      columns: ["membership_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["id"]
    }
                  ]
                },"membership_roles": {
                  Row: {
                    "membership_id": string,"role_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "membership_id": string,"role_id": string
                  }
                  Update: {
                    "membership_id"?: string,"role_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "membership_roles_membership_id_fkey"
      columns: ["membership_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "membership_roles_role_id_fkey"
      columns: ["role_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "active": boolean,"created_at": string,"id": string,"invited_by": string | null,"organization_id": string,"profile_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"invited_by"?: string | null,"organization_id": string,"profile_id": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"invited_by"?: string | null,"organization_id"?: string,"profile_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "attachment_id": string | null,"author_id": string | null,"author_kind": string,"body": string,"conversation_id": string,"created_at": string,"direction": string,"error": string | null,"id": string,"is_internal_note": boolean,"organization_id": string,"provider": string | null,"provider_message_id": string | null,"risk_categories": (string)[],"status": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attachment_id"?: string | null,"author_id"?: string | null,"author_kind": string,"body"?: string,"conversation_id": string,"created_at"?: string,"direction": string,"error"?: string | null,"id"?: string,"is_internal_note"?: boolean,"organization_id": string,"provider"?: string | null,"provider_message_id"?: string | null,"risk_categories"?: (string)[],"status"?: string,"type"?: string
                  }
                  Update: {
                    "attachment_id"?: string | null,"author_id"?: string | null,"author_kind"?: string,"body"?: string,"conversation_id"?: string,"created_at"?: string,"direction"?: string,"error"?: string | null,"id"?: string,"is_internal_note"?: boolean,"organization_id"?: string,"provider"?: string | null,"provider_message_id"?: string | null,"risk_categories"?: (string)[],"status"?: string,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_attachment_id_fkey"
      columns: ["attachment_id"]
isOneToOne: false
      referencedRelation: "attachments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"mfa_recovery_requests": {
                  Row: {
                    "created_at": string,"decided_at": string | null,"decided_by": string | null,"decided_reason": string | null,"expires_at": string,"id": string,"organization_id": string,"reason": string,"requested_by": string,"self_request": boolean,"status": string,"target_profile_id": string,"verification_method": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decided_reason"?: string | null,"expires_at"?: string,"id"?: string,"organization_id": string,"reason": string,"requested_by": string,"self_request": boolean,"status"?: string,"target_profile_id": string,"verification_method"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decided_reason"?: string | null,"expires_at"?: string,"id"?: string,"organization_id"?: string,"reason"?: string,"requested_by"?: string,"self_request"?: boolean,"status"?: string,"target_profile_id"?: string,"verification_method"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mfa_recovery_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mfa_recovery_requests_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mfa_recovery_requests_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mfa_recovery_requests_target_profile_id_fkey"
      columns: ["target_profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"model_specifications": {
                  Row: {
                    "approval_status": string,"approved_at": string | null,"approved_by": string | null,"created_at": string,"created_by": string | null,"firmware_range": string | null,"id": string,"model_id": string,"organization_id": string,"source_document_version_id": string | null,"source_page": number | null,"spec": NonNullable<Json>,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approval_status"?: string,"approved_at"?: string | null,"approved_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"firmware_range"?: string | null,"id"?: string,"model_id": string,"organization_id": string,"source_document_version_id"?: string | null,"source_page"?: number | null,"spec"?: NonNullable<Json>,"version": number
                  }
                  Update: {
                    "approval_status"?: string,"approved_at"?: string | null,"approved_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"firmware_range"?: string | null,"id"?: string,"model_id"?: string,"organization_id"?: string,"source_document_version_id"?: string | null,"source_page"?: number | null,"spec"?: NonNullable<Json>,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "model_specifications_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "model_specifications_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "model_specifications_model_id_fkey"
      columns: ["model_id"]
isOneToOne: false
      referencedRelation: "product_models"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "model_specifications_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "model_specifications_source_fk"
      columns: ["source_document_version_id"]
isOneToOne: false
      referencedRelation: "document_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body": string | null,"created_at": string,"id": string,"link": string | null,"organization_id": string,"read_at": string | null,"recipient_id": string,"title": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"id"?: string,"link"?: string | null,"organization_id": string,"read_at"?: string | null,"recipient_id": string,"title": string,"type": string
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"id"?: string,"link"?: string | null,"organization_id"?: string,"read_at"?: string | null,"recipient_id"?: string,"title"?: string,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "cnpj": string | null,"created_at": string,"id": string,"is_demo": boolean,"name": string,"settings": NonNullable<Json>,"slug": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cnpj"?: string | null,"created_at"?: string,"id"?: string,"is_demo"?: boolean,"name": string,"settings"?: NonNullable<Json>,"slug": string,"updated_at"?: string
                  }
                  Update: {
                    "cnpj"?: string | null,"created_at"?: string,"id"?: string,"is_demo"?: boolean,"name"?: string,"settings"?: NonNullable<Json>,"slug"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"outbox": {
                  Row: {
                    "attempts": number,"author_kind": string,"channel": string,"control_version_at_enqueue": number,"conversation_id": string,"created_at": string,"id": string,"idempotency_key": string,"last_error": string | null,"message_id": string,"next_attempt_at": string,"organization_id": string,"sent_at": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"author_kind": string,"channel": string,"control_version_at_enqueue": number,"conversation_id": string,"created_at"?: string,"id"?: string,"idempotency_key": string,"last_error"?: string | null,"message_id": string,"next_attempt_at"?: string,"organization_id": string,"sent_at"?: string | null,"status"?: string
                  }
                  Update: {
                    "attempts"?: number,"author_kind"?: string,"channel"?: string,"control_version_at_enqueue"?: number,"conversation_id"?: string,"created_at"?: string,"id"?: string,"idempotency_key"?: string,"last_error"?: string | null,"message_id"?: string,"next_attempt_at"?: string,"organization_id"?: string,"sent_at"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "outbox_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "outbox_message_id_fkey"
      columns: ["message_id"]
isOneToOne: true
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "outbox_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"part_compatibilities": {
                  Row: {
                    "created_at": string,"firmware_max": string | null,"firmware_min": string | null,"model_id": string,"organization_id": string,"part_id": string,"source_note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"firmware_max"?: string | null,"firmware_min"?: string | null,"model_id": string,"organization_id": string,"part_id": string,"source_note"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"firmware_max"?: string | null,"firmware_min"?: string | null,"model_id"?: string,"organization_id"?: string,"part_id"?: string,"source_note"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "part_compatibilities_model_id_fkey"
      columns: ["model_id"]
isOneToOne: false
      referencedRelation: "product_models"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "part_compatibilities_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "part_compatibilities_part_id_fkey"
      columns: ["part_id"]
isOneToOne: false
      referencedRelation: "parts"
      referencedColumns: ["id"]
    }
                  ]
                },"part_replacements": {
                  Row: {
                    "cost_brl": number,"created_at": string,"equipment_id": string,"id": string,"lot": string | null,"maintenance_record_id": string | null,"organization_id": string,"part_id": string,"reason": string,"recorded_by": string,"replaced_at": string,"serial_installed": string | null,"serial_removed": string | null,"service_visit_id": string | null,"technician_id": string | null,"ticket_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_brl"?: number,"created_at"?: string,"equipment_id": string,"id"?: string,"lot"?: string | null,"maintenance_record_id"?: string | null,"organization_id": string,"part_id": string,"reason": string,"recorded_by": string,"replaced_at"?: string,"serial_installed"?: string | null,"serial_removed"?: string | null,"service_visit_id"?: string | null,"technician_id"?: string | null,"ticket_id"?: string | null
                  }
                  Update: {
                    "cost_brl"?: number,"created_at"?: string,"equipment_id"?: string,"id"?: string,"lot"?: string | null,"maintenance_record_id"?: string | null,"organization_id"?: string,"part_id"?: string,"reason"?: string,"recorded_by"?: string,"replaced_at"?: string,"serial_installed"?: string | null,"serial_removed"?: string | null,"service_visit_id"?: string | null,"technician_id"?: string | null,"ticket_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "part_replacements_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "part_replacements_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "part_replacements_part_id_fkey"
      columns: ["part_id"]
isOneToOne: false
      referencedRelation: "parts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "part_replacements_record_fk"
      columns: ["maintenance_record_id"]
isOneToOne: false
      referencedRelation: "maintenance_records"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "part_replacements_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "part_replacements_service_visit_id_fkey"
      columns: ["service_visit_id"]
isOneToOne: false
      referencedRelation: "service_visits"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "part_replacements_technician_id_fkey"
      columns: ["technician_id"]
isOneToOne: false
      referencedRelation: "technicians"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "part_replacements_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"parts": {
                  Row: {
                    "active": boolean,"code": string,"created_at": string,"family": string | null,"id": string,"manufacturer_part_number": string | null,"name": string,"notes": string | null,"organization_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"created_at"?: string,"family"?: string | null,"id"?: string,"manufacturer_part_number"?: string | null,"name": string,"notes"?: string | null,"organization_id": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"created_at"?: string,"family"?: string | null,"id"?: string,"manufacturer_part_number"?: string | null,"name"?: string,"notes"?: string | null,"organization_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "parts_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"permissions": {
                  Row: {
                    "code": string,"description": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"description": string
                  }
                  Update: {
                    "code"?: string,"description"?: string
                  }
                  Relationships: [
                    
                  ]
                },"product_models": {
                  Row: {
                    "code": string,"commercial_name": string,"connector_types": (string)[],"created_at": string,"department_id": string | null,"family": string,"id": string,"manufacturer_id": string | null,"notes": string | null,"organization_id": string,"power_kw": number | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"commercial_name": string,"connector_types"?: (string)[],"created_at"?: string,"department_id"?: string | null,"family": string,"id"?: string,"manufacturer_id"?: string | null,"notes"?: string | null,"organization_id": string,"power_kw"?: number | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"commercial_name"?: string,"connector_types"?: (string)[],"created_at"?: string,"department_id"?: string | null,"family"?: string,"id"?: string,"manufacturer_id"?: string | null,"notes"?: string | null,"organization_id"?: string,"power_kw"?: number | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_models_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_models_manufacturer_id_fkey"
      columns: ["manufacturer_id"]
isOneToOne: false
      referencedRelation: "manufacturers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_models_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string | null,"full_name": string,"id": string,"kind": string,"phone_e164": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string | null,"full_name"?: string,"id": string,"kind"?: string,"phone_e164"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string | null,"full_name"?: string,"id"?: string,"kind"?: string,"phone_e164"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reports": {
                  Row: {
                    "commissioning_id": string | null,"created_at": string,"data": NonNullable<Json>,"error": string | null,"generated_at": string | null,"id": string,"kind": string,"organization_id": string,"preliminary": boolean,"requested_by": string | null,"sha256": string | null,"status": string,"storage_path": string | null,"ticket_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "commissioning_id"?: string | null,"created_at"?: string,"data": NonNullable<Json>,"error"?: string | null,"generated_at"?: string | null,"id"?: string,"kind"?: string,"organization_id": string,"preliminary"?: boolean,"requested_by"?: string | null,"sha256"?: string | null,"status"?: string,"storage_path"?: string | null,"ticket_id": string,"version": number
                  }
                  Update: {
                    "commissioning_id"?: string | null,"created_at"?: string,"data"?: NonNullable<Json>,"error"?: string | null,"generated_at"?: string | null,"id"?: string,"kind"?: string,"organization_id"?: string,"preliminary"?: boolean,"requested_by"?: string | null,"sha256"?: string | null,"status"?: string,"storage_path"?: string | null,"ticket_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_commissioning_id_fkey"
      columns: ["commissioning_id"]
isOneToOne: false
      referencedRelation: "commissionings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"risk_terms": {
                  Row: {
                    "active": boolean,"category": string,"created_at": string,"created_by": string | null,"id": string,"organization_id": string,"pattern": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"category": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"organization_id": string,"pattern": string
                  }
                  Update: {
                    "active"?: boolean,"category"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"organization_id"?: string,"pattern"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "risk_terms_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "risk_terms_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"rma_cases": {
                  Row: {
                    "accepted_at": string | null,"accepted_by_name": string | null,"authorized_by": string,"costs": NonNullable<Json>,"created_at": string,"decision_id": string,"equipment_id": string | null,"expense_limit_id": string | null,"id": string,"logistics": NonNullable<Json>,"logistics_cost_brl": number,"organization_id": string,"received_photos": (string)[],"rma_number": string,"status": string,"ticket_id": string,"tracking_code": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by_name"?: string | null,"authorized_by": string,"costs"?: NonNullable<Json>,"created_at"?: string,"decision_id": string,"equipment_id"?: string | null,"expense_limit_id"?: string | null,"id"?: string,"logistics"?: NonNullable<Json>,"logistics_cost_brl"?: number,"organization_id": string,"received_photos"?: (string)[],"rma_number": string,"status"?: string,"ticket_id": string,"tracking_code"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by_name"?: string | null,"authorized_by"?: string,"costs"?: NonNullable<Json>,"created_at"?: string,"decision_id"?: string,"equipment_id"?: string | null,"expense_limit_id"?: string | null,"id"?: string,"logistics"?: NonNullable<Json>,"logistics_cost_brl"?: number,"organization_id"?: string,"received_photos"?: (string)[],"rma_number"?: string,"status"?: string,"ticket_id"?: string,"tracking_code"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rma_cases_authorized_by_fkey"
      columns: ["authorized_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rma_cases_decision_id_fkey"
      columns: ["decision_id"]
isOneToOne: false
      referencedRelation: "decisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rma_cases_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rma_cases_expense_limit_id_fkey"
      columns: ["expense_limit_id"]
isOneToOne: false
      referencedRelation: "approval_limits"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rma_cases_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rma_cases_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"rma_events": {
                  Row: {
                    "actor_id": string | null,"attachment_ids": (string)[],"from_status": string | null,"id": number,"note": string | null,"occurred_at": string,"organization_id": string,"rma_id": string,"to_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"attachment_ids"?: (string)[],"from_status"?: string | null,"id"?: never,"note"?: string | null,"occurred_at"?: string,"organization_id": string,"rma_id": string,"to_status": string
                  }
                  Update: {
                    "actor_id"?: string | null,"attachment_ids"?: (string)[],"from_status"?: string | null,"id"?: never,"note"?: string | null,"occurred_at"?: string,"organization_id"?: string,"rma_id"?: string,"to_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rma_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rma_events_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rma_events_rma_id_fkey"
      columns: ["rma_id"]
isOneToOne: false
      referencedRelation: "rma_cases"
      referencedColumns: ["id"]
    }
                  ]
                },"rma_transitions": {
                  Row: {
                    "from_status": string,"to_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "from_status": string,"to_status": string
                  }
                  Update: {
                    "from_status"?: string,"to_status"?: string
                  }
                  Relationships: [
                    
                  ]
                },"role_permissions": {
                  Row: {
                    "permission_code": string,"role_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "permission_code": string,"role_id": string
                  }
                  Update: {
                    "permission_code"?: string,"role_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "role_permissions_permission_code_fkey"
      columns: ["permission_code"]
isOneToOne: false
      referencedRelation: "permissions"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "role_permissions_role_id_fkey"
      columns: ["role_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id"]
    }
                  ]
                },"roles": {
                  Row: {
                    "code": string,"description": string,"id": string,"is_system": boolean,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"description"?: string,"id"?: string,"is_system"?: boolean,"name": string
                  }
                  Update: {
                    "code"?: string,"description"?: string,"id"?: string,"is_system"?: boolean,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"safety_messages": {
                  Row: {
                    "body": string,"organization_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"organization_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "body"?: string,"organization_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "safety_messages_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: true
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "safety_messages_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"sales_documents": {
                  Row: {
                    "created_at": string,"customer_id": string,"delivered_at": string | null,"equipment_id": string | null,"id": string,"issued_at": string | null,"kind": string,"number": string | null,"organization_id": string,"protected": boolean,"storage_path": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"customer_id": string,"delivered_at"?: string | null,"equipment_id"?: string | null,"id"?: string,"issued_at"?: string | null,"kind": string,"number"?: string | null,"organization_id": string,"protected"?: boolean,"storage_path"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"customer_id"?: string,"delivered_at"?: string | null,"equipment_id"?: string | null,"id"?: string,"issued_at"?: string | null,"kind"?: string,"number"?: string | null,"organization_id"?: string,"protected"?: boolean,"storage_path"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_documents_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_documents_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_documents_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"security_events": {
                  Row: {
                    "created_at": string,"detail": NonNullable<Json>,"event_type": string,"external_id": string | null,"id": number,"ip": unknown,"organization_id": string | null,"profile_id": string | null,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"detail"?: NonNullable<Json>,"event_type": string,"external_id"?: string | null,"id"?: never,"ip"?: unknown,"organization_id"?: string | null,"profile_id"?: string | null,"source": string
                  }
                  Update: {
                    "created_at"?: string,"detail"?: NonNullable<Json>,"event_type"?: string,"external_id"?: string | null,"id"?: never,"ip"?: unknown,"organization_id"?: string | null,"profile_id"?: string | null,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "security_events_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "security_events_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"security_settings": {
                  Row: {
                    "lockout_minutes": number,"lockout_threshold": number,"mfa_enforced": boolean,"mfa_required_roles": (string)[],"organization_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "lockout_minutes"?: number,"lockout_threshold"?: number,"mfa_enforced"?: boolean,"mfa_required_roles"?: (string)[],"organization_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "lockout_minutes"?: number,"lockout_threshold"?: number,"mfa_enforced"?: boolean,"mfa_required_roles"?: (string)[],"organization_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "security_settings_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: true
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "security_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"security_sync_state": {
                  Row: {
                    "key": string,"last_created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"last_created_at"?: string
                  }
                  Update: {
                    "key"?: string,"last_created_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"service_orders": {
                  Row: {
                    "authorized_by": string,"cancel_reason": string | null,"closed_at": string | null,"created_at": string,"decision_id": string,"description": string,"equipment_id": string | null,"id": string,"number": string,"organization_id": string,"status": string,"ticket_id": string,"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "authorized_by": string,"cancel_reason"?: string | null,"closed_at"?: string | null,"created_at"?: string,"decision_id": string,"description": string,"equipment_id"?: string | null,"id"?: string,"number": string,"organization_id": string,"status"?: string,"ticket_id": string,"type": string,"updated_at"?: string
                  }
                  Update: {
                    "authorized_by"?: string,"cancel_reason"?: string | null,"closed_at"?: string | null,"created_at"?: string,"decision_id"?: string,"description"?: string,"equipment_id"?: string | null,"id"?: string,"number"?: string,"organization_id"?: string,"status"?: string,"ticket_id"?: string,"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_orders_authorized_by_fkey"
      columns: ["authorized_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_orders_decision_id_fkey"
      columns: ["decision_id"]
isOneToOne: false
      referencedRelation: "decisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_orders_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_orders_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_orders_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"service_visits": {
                  Row: {
                    "cancel_reason": string | null,"checkin_at": string | null,"checkin_location": Json | null,"checklist_run_id": string | null,"checkout_at": string | null,"created_at": string,"id": string,"organization_id": string,"outcome": string | null,"report": string | null,"required_qualifications": (string)[],"scheduled_by": string,"scheduled_end": string,"scheduled_start": string,"service_order_id": string,"status": string,"technician_id": string,"ticket_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"checkin_at"?: string | null,"checkin_location"?: Json | null,"checklist_run_id"?: string | null,"checkout_at"?: string | null,"created_at"?: string,"id"?: string,"organization_id": string,"outcome"?: string | null,"report"?: string | null,"required_qualifications"?: (string)[],"scheduled_by": string,"scheduled_end": string,"scheduled_start": string,"service_order_id": string,"status"?: string,"technician_id": string,"ticket_id": string,"updated_at"?: string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"checkin_at"?: string | null,"checkin_location"?: Json | null,"checklist_run_id"?: string | null,"checkout_at"?: string | null,"created_at"?: string,"id"?: string,"organization_id"?: string,"outcome"?: string | null,"report"?: string | null,"required_qualifications"?: (string)[],"scheduled_by"?: string,"scheduled_end"?: string,"scheduled_start"?: string,"service_order_id"?: string,"status"?: string,"technician_id"?: string,"ticket_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_visits_checklist_run_id_fkey"
      columns: ["checklist_run_id"]
isOneToOne: false
      referencedRelation: "checklist_runs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_visits_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_visits_scheduled_by_fkey"
      columns: ["scheduled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_visits_service_order_id_fkey"
      columns: ["service_order_id"]
isOneToOne: false
      referencedRelation: "service_orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_visits_technician_id_fkey"
      columns: ["technician_id"]
isOneToOne: false
      referencedRelation: "technicians"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_visits_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"sla_policies": {
                  Row: {
                    "active": boolean,"approved_at": string | null,"approved_by": string | null,"created_at": string,"department_id": string | null,"id": string,"milestones": NonNullable<Json>,"organization_id": string,"priority": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"approved_at"?: string | null,"approved_by"?: string | null,"created_at"?: string,"department_id"?: string | null,"id"?: string,"milestones": NonNullable<Json>,"organization_id": string,"priority": string,"version"?: number
                  }
                  Update: {
                    "active"?: boolean,"approved_at"?: string | null,"approved_by"?: string | null,"created_at"?: string,"department_id"?: string | null,"id"?: string,"milestones"?: NonNullable<Json>,"organization_id"?: string,"priority"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sla_policies_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sla_policies_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sla_policies_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"technical_reviews": {
                  Row: {
                    "aal": string,"author_id": string,"conclusion": string,"diagnosis_id": string | null,"evidence_ids": (string)[],"id": string,"justification": string,"next_action": string,"organization_id": string,"references_": NonNullable<Json>,"revision": number,"signed_at": string,"supersedes_id": string | null,"ticket_id": string,"warranty_claim_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aal": string,"author_id": string,"conclusion": string,"diagnosis_id"?: string | null,"evidence_ids"?: (string)[],"id"?: string,"justification": string,"next_action": string,"organization_id": string,"references_"?: NonNullable<Json>,"revision": number,"signed_at"?: string,"supersedes_id"?: string | null,"ticket_id": string,"warranty_claim_id"?: string | null
                  }
                  Update: {
                    "aal"?: string,"author_id"?: string,"conclusion"?: string,"diagnosis_id"?: string | null,"evidence_ids"?: (string)[],"id"?: string,"justification"?: string,"next_action"?: string,"organization_id"?: string,"references_"?: NonNullable<Json>,"revision"?: number,"signed_at"?: string,"supersedes_id"?: string | null,"ticket_id"?: string,"warranty_claim_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "technical_reviews_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "technical_reviews_diagnosis_id_fkey"
      columns: ["diagnosis_id"]
isOneToOne: false
      referencedRelation: "diagnoses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "technical_reviews_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "technical_reviews_supersedes_id_fkey"
      columns: ["supersedes_id"]
isOneToOne: false
      referencedRelation: "technical_reviews"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "technical_reviews_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "technical_reviews_warranty_claim_id_fkey"
      columns: ["warranty_claim_id"]
isOneToOne: false
      referencedRelation: "warranty_claims"
      referencedColumns: ["id"]
    }
                  ]
                },"technicians": {
                  Row: {
                    "active": boolean,"created_at": string,"id": string,"notes": string | null,"organization_id": string,"profile_id": string,"qualifications": NonNullable<Json>,"regions": (string)[],"specialties": (string)[],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"notes"?: string | null,"organization_id": string,"profile_id": string,"qualifications"?: NonNullable<Json>,"regions"?: (string)[],"specialties"?: (string)[],"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"notes"?: string | null,"organization_id"?: string,"profile_id"?: string,"qualifications"?: NonNullable<Json>,"regions"?: (string)[],"specialties"?: (string)[],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "technicians_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "technicians_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ticket_assignments": {
                  Row: {
                    "active": boolean,"assigned_by": string | null,"assignee_id": string,"created_at": string,"id": string,"organization_id": string,"reason": string | null,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"assigned_by"?: string | null,"assignee_id": string,"created_at"?: string,"id"?: string,"organization_id": string,"reason"?: string | null,"ticket_id": string
                  }
                  Update: {
                    "active"?: boolean,"assigned_by"?: string | null,"assignee_id"?: string,"created_at"?: string,"id"?: string,"organization_id"?: string,"reason"?: string | null,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_assignments_assigned_by_fkey"
      columns: ["assigned_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_assignments_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_assignments_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_assignments_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"ticket_deadlines": {
                  Row: {
                    "alerted_levels": (number)[],"breached_at": string | null,"created_at": string,"due_at": string,"escalated_at": string | null,"escalated_to": string | null,"id": string,"kind": string,"label": string,"met_at": string | null,"milestone": string,"organization_id": string,"paused": boolean,"sla_policy_id": string | null,"starts_at": string,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alerted_levels"?: (number)[],"breached_at"?: string | null,"created_at"?: string,"due_at": string,"escalated_at"?: string | null,"escalated_to"?: string | null,"id"?: string,"kind": string,"label": string,"met_at"?: string | null,"milestone": string,"organization_id": string,"paused"?: boolean,"sla_policy_id"?: string | null,"starts_at": string,"ticket_id": string
                  }
                  Update: {
                    "alerted_levels"?: (number)[],"breached_at"?: string | null,"created_at"?: string,"due_at"?: string,"escalated_at"?: string | null,"escalated_to"?: string | null,"id"?: string,"kind"?: string,"label"?: string,"met_at"?: string | null,"milestone"?: string,"organization_id"?: string,"paused"?: boolean,"sla_policy_id"?: string | null,"starts_at"?: string,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_deadlines_escalated_to_fkey"
      columns: ["escalated_to"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_deadlines_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_deadlines_sla_policy_id_fkey"
      columns: ["sla_policy_id"]
isOneToOne: false
      referencedRelation: "sla_policies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_deadlines_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"ticket_events": {
                  Row: {
                    "actor_id": string | null,"actor_kind": string,"from_value": string | null,"id": number,"occurred_at": string,"organization_id": string,"payload": NonNullable<Json>,"reason": string | null,"ticket_id": string,"to_value": string | null,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"actor_kind"?: string,"from_value"?: string | null,"id"?: never,"occurred_at"?: string,"organization_id": string,"payload"?: NonNullable<Json>,"reason"?: string | null,"ticket_id": string,"to_value"?: string | null,"type": string
                  }
                  Update: {
                    "actor_id"?: string | null,"actor_kind"?: string,"from_value"?: string | null,"id"?: never,"occurred_at"?: string,"organization_id"?: string,"payload"?: NonNullable<Json>,"reason"?: string | null,"ticket_id"?: string,"to_value"?: string | null,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_events_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_events_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"ticket_messages": {
                  Row: {
                    "message_id": string,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "message_id": string,"ticket_id": string
                  }
                  Update: {
                    "message_id"?: string,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_messages_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_messages_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"ticket_relations": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"kind": string,"organization_id": string,"related_id": string,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"kind": string,"organization_id": string,"related_id": string,"ticket_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: string,"organization_id"?: string,"related_id"?: string,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_relations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_relations_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_relations_related_id_fkey"
      columns: ["related_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_relations_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"ticket_status_transitions": {
                  Row: {
                    "allowed_actor_kinds": (string)[],"from_status": string,"permission_code": string,"requires_reason": boolean,"to_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allowed_actor_kinds"?: (string)[],"from_status": string,"permission_code": string,"requires_reason"?: boolean,"to_status": string
                  }
                  Update: {
                    "allowed_actor_kinds"?: (string)[],"from_status"?: string,"permission_code"?: string,"requires_reason"?: boolean,"to_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_status_transitions_from_status_fkey"
      columns: ["from_status"]
isOneToOne: false
      referencedRelation: "ticket_statuses"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "ticket_status_transitions_to_status_fkey"
      columns: ["to_status"]
isOneToOne: false
      referencedRelation: "ticket_statuses"
      referencedColumns: ["code"]
    }
                  ]
                },"ticket_statuses": {
                  Row: {
                    "code": string,"is_final": boolean,"label": string,"sort_order": number,"waits_customer": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"is_final"?: boolean,"label": string,"sort_order": number,"waits_customer"?: boolean
                  }
                  Update: {
                    "code"?: string,"is_final"?: boolean,"label"?: string,"sort_order"?: number,"waits_customer"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"tickets": {
                  Row: {
                    "assigned_to": string | null,"category": string | null,"channel": string,"classification": string,"closed_at": string | null,"contact_id": string | null,"created_at": string,"created_by": string | null,"customer_id": string | null,"department_id": string,"description": string,"equipment_id": string | null,"first_manifestation_at": string,"first_manifestation_message_id": string | null,"id": string,"organization_id": string,"priority": string,"priority_locked": boolean,"protocol_number": string,"related_ticket_id": string | null,"reopened_count": number,"resolved_at": string | null,"risk_flags": (string)[],"status": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_to"?: string | null,"category"?: string | null,"channel": string,"classification": string,"closed_at"?: string | null,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"department_id": string,"description"?: string,"equipment_id"?: string | null,"first_manifestation_at": string,"first_manifestation_message_id"?: string | null,"id"?: string,"organization_id": string,"priority"?: string,"priority_locked"?: boolean,"protocol_number": string,"related_ticket_id"?: string | null,"reopened_count"?: number,"resolved_at"?: string | null,"risk_flags"?: (string)[],"status"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "assigned_to"?: string | null,"category"?: string | null,"channel"?: string,"classification"?: string,"closed_at"?: string | null,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"department_id"?: string,"description"?: string,"equipment_id"?: string | null,"first_manifestation_at"?: string,"first_manifestation_message_id"?: string | null,"id"?: string,"organization_id"?: string,"priority"?: string,"priority_locked"?: boolean,"protocol_number"?: string,"related_ticket_id"?: string | null,"reopened_count"?: number,"resolved_at"?: string | null,"risk_flags"?: (string)[],"status"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tickets_assigned_to_fkey"
      columns: ["assigned_to"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "customer_contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_related_ticket_id_fkey"
      columns: ["related_ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_status_fkey"
      columns: ["status"]
isOneToOne: false
      referencedRelation: "ticket_statuses"
      referencedColumns: ["code"]
    }
                  ]
                },"upload_policies": {
                  Row: {
                    "category": string,"enabled": boolean,"max_bytes": number,"mime_types": (string)[],"organization_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"enabled"?: boolean,"max_bytes": number,"mime_types": (string)[],"organization_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "category"?: string,"enabled"?: boolean,"max_bytes"?: number,"mime_types"?: (string)[],"organization_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "upload_policies_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "upload_policies_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"warranty_claims": {
                  Row: {
                    "cancel_reason": string | null,"claimed_at": string,"consumer_relationship": string,"contract_status": string,"contract_until": string | null,"coverage_status": string,"created_at": string,"decided_at": string | null,"equipment_id": string | null,"id": string,"install_date": string | null,"legal_policy_id": string | null,"opened_by": string | null,"organization_id": string,"pending_items": NonNullable<Json>,"policy_id": string | null,"purchase_date": string | null,"ticket_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"claimed_at": string,"consumer_relationship"?: string,"contract_status"?: string,"contract_until"?: string | null,"coverage_status"?: string,"created_at"?: string,"decided_at"?: string | null,"equipment_id"?: string | null,"id"?: string,"install_date"?: string | null,"legal_policy_id"?: string | null,"opened_by"?: string | null,"organization_id": string,"pending_items"?: NonNullable<Json>,"policy_id"?: string | null,"purchase_date"?: string | null,"ticket_id": string,"updated_at"?: string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"claimed_at"?: string,"consumer_relationship"?: string,"contract_status"?: string,"contract_until"?: string | null,"coverage_status"?: string,"created_at"?: string,"decided_at"?: string | null,"equipment_id"?: string | null,"id"?: string,"install_date"?: string | null,"legal_policy_id"?: string | null,"opened_by"?: string | null,"organization_id"?: string,"pending_items"?: NonNullable<Json>,"policy_id"?: string | null,"purchase_date"?: string | null,"ticket_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "warranty_claims_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranty_claims_legal_policy_id_fkey"
      columns: ["legal_policy_id"]
isOneToOne: false
      referencedRelation: "warranty_policies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranty_claims_opened_by_fkey"
      columns: ["opened_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranty_claims_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranty_claims_policy_id_fkey"
      columns: ["policy_id"]
isOneToOne: false
      referencedRelation: "warranty_policies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranty_claims_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"warranty_policies": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"code": string,"conditions": NonNullable<Json>,"created_at": string,"created_by": string | null,"duration_months": number | null,"family": string | null,"id": string,"kind": string,"legal_review_status": string,"legal_reviewed_by_name": string | null,"model_id": string | null,"name": string,"notes": string | null,"organization_id": string,"status": string,"valid_from": string | null,"valid_to": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"code": string,"conditions"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"duration_months"?: number | null,"family"?: string | null,"id"?: string,"kind": string,"legal_review_status"?: string,"legal_reviewed_by_name"?: string | null,"model_id"?: string | null,"name": string,"notes"?: string | null,"organization_id": string,"status"?: string,"valid_from"?: string | null,"valid_to"?: string | null,"version"?: number
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"code"?: string,"conditions"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"duration_months"?: number | null,"family"?: string | null,"id"?: string,"kind"?: string,"legal_review_status"?: string,"legal_reviewed_by_name"?: string | null,"model_id"?: string | null,"name"?: string,"notes"?: string | null,"organization_id"?: string,"status"?: string,"valid_from"?: string | null,"valid_to"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "warranty_policies_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranty_policies_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranty_policies_model_id_fkey"
      columns: ["model_id"]
isOneToOne: false
      referencedRelation: "product_models"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranty_policies_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"webhook_events": {
                  Row: {
                    "error": string | null,"external_id": string,"id": string,"kind": string,"organization_id": string | null,"payload": NonNullable<Json>,"processed_at": string | null,"provider": string,"received_at": string,"signature_valid": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "error"?: string | null,"external_id": string,"id"?: string,"kind": string,"organization_id"?: string | null,"payload": NonNullable<Json>,"processed_at"?: string | null,"provider": string,"received_at"?: string,"signature_valid": boolean
                  }
                  Update: {
                    "error"?: string | null,"external_id"?: string,"id"?: string,"kind"?: string,"organization_id"?: string | null,"payload"?: NonNullable<Json>,"processed_at"?: string | null,"provider"?: string,"received_at"?: string,"signature_valid"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "webhook_events_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "ai_improvement_decide":
{ Args: { "p_approve": boolean,"p_audience"?: string,"p_improvement": string,"p_note": string }; Returns: string
                           },
"ai_improvement_mark_applied":
{ Args: { "p_improvement": string,"p_ref": string }; Returns: undefined
                           },
"ai_improvement_propose":
{ Args: { "p_content": string,"p_kind": string,"p_org": string,"p_review": string,"p_target"?: Json,"p_title": string }; Returns: string
                           },
"ai_model_config_set":
{ Args: { "p_model": string,"p_org": string,"p_params": Json,"p_purpose": string }; Returns: undefined
                           },
"ai_prompt_activate":
{ Args: { "p_key": string,"p_org": string,"p_version": number }; Returns: undefined
                           },
"ai_prompt_save":
{ Args: { "p_content": string,"p_key": string,"p_note"?: string,"p_org": string }; Returns: number
                           },
"ai_quality_metrics":
{ Args: { "p_from": string,"p_org": string,"p_to": string }; Returns: Json
                           },
"ai_response_review":
{ Args: { "p_documents"?: Json,"p_ideal": string,"p_issues": (string)[],"p_message": string,"p_notes": string,"p_verdict": string }; Returns: string
                           },
"ai_suggestion_decide":
{ Args: { "p_action": string,"p_final_text"?: string,"p_reason"?: string,"p_suggestion": string }; Returns: string
                           },
"ai_suggestion_request":
{ Args: { "p_conversation": string }; Returns: string
                           },
"attachment_confirm":
{ Args: { "p_attachment": string,"p_ok": boolean }; Returns: undefined
                           },
"attachment_register":
{ Args: { "p_description"?: string,"p_evidence_type"?: string,"p_file_name": string,"p_mime_type": string,"p_size_bytes": number,"p_ticket": string,"p_visibility"?: string }; Returns: {
              "attachment_id": string,"bucket": string,"storage_path": string
            }[]
                           },
"audit_list":
{ Args: { "p_before_id"?: number,"p_entity"?: string,"p_entity_id"?: string,"p_limit"?: number,"p_org": string }; Returns: {
              "action": string,"actor_id": string,"actor_kind": string,"actor_name": string,"after": Json,"at": string,"before": Json,"entity": string,"entity_id": string,"id": number
            }[]
                           },
"automation_rule_update":
{ Args: { "p_active": boolean,"p_max_runs": number,"p_min_interval": number,"p_params": Json,"p_reason": string,"p_rule": string }; Returns: undefined
                           },
"case_to_article":
{ Args: { "p_ticket": string,"p_title"?: string }; Returns: string
                           },
"checklist_approve":
{ Args: { "p_version": string }; Returns: undefined
                           },
"checklist_cancel":
{ Args: { "p_reason": string,"p_run": string }; Returns: undefined
                           },
"checklist_record":
{ Args: { "p_attachments"?: (string)[],"p_facts"?: Json,"p_item": string,"p_observation"?: string,"p_result": string,"p_run": string,"p_value"?: number }; Returns: Json
                           },
"checklist_resume":
{ Args: { "p_reason": string,"p_run": string }; Returns: Json
                           },
"checklist_save_version":
{ Args: { "p_definition": Json,"p_note": string,"p_template": string }; Returns: number
                           },
"checklist_set_facts":
{ Args: { "p_facts": Json,"p_run": string }; Returns: Json
                           },
"checklist_start":
{ Args: { "p_code": string,"p_ticket": string }; Returns: Json
                           },
"checklist_template_create":
{ Args: { "p_code": string,"p_family": (string)[],"p_name": string,"p_org": string,"p_symptoms": (string)[] }; Returns: string
                           },
"commissioning_accept":
{ Args: { "p_accept": boolean,"p_channel"?: string,"p_commissioning": string,"p_document_partial": string,"p_name": string,"p_reason"?: string }; Returns: undefined
                           },
"commissioning_cancel":
{ Args: { "p_commissioning": string,"p_reason": string }; Returns: undefined
                           },
"commissioning_complete":
{ Args: { "p_commissioning": string,"p_firmware": string,"p_installed_on"?: string,"p_ocpp_id": string }; Returns: string
                           },
"commissioning_record_item":
{ Args: { "p_code": string,"p_commissioning": string,"p_evidence"?: (string)[],"p_note"?: string,"p_result": string,"p_value"?: number,"p_value_text"?: string }; Returns: undefined
                           },
"commissioning_start":
{ Args: { "p_equipment": string,"p_site"?: Json,"p_technician": string }; Returns: string
                           },
"conversation_add_note":
{ Args: { "p_body": string,"p_conversation": string }; Returns: string
                           },
"conversation_link":
{ Args: { "p_conversation": string,"p_customer": string,"p_ticket"?: string }; Returns: undefined
                           },
"conversation_mark_read":
{ Args: { "p_conversation": string }; Returns: undefined
                           },
"conversation_open_ticket":
{ Args: { "p_classification": string,"p_conversation": string,"p_department": string,"p_priority"?: string,"p_title": string }; Returns: string
                           },
"conversation_return_to_ai":
{ Args: { "p_conversation": string,"p_reason": string }; Returns: number
                           },
"conversation_send_human":
{ Args: { "p_body": string,"p_conversation": string }; Returns: string
                           },
"conversation_take_over":
{ Args: { "p_conversation": string }; Returns: number
                           },
"customer_create":
{ Args: { "p_city"?: string,"p_contact_email"?: string,"p_contact_name"?: string,"p_contact_phone"?: string,"p_document"?: string,"p_legal_name": string,"p_org": string,"p_segment"?: string,"p_state"?: string,"p_trade_name"?: string,"p_type": string }; Returns: string
                           },
"customer_find_by_document":
{ Args: { "p_document": string,"p_org": string }; Returns: string
                           },
"dashboard_summary":
{ Args: { "p_org": string }; Returns: Json
                           },
"decision_message_discard":
{ Args: { "p_draft": string,"p_reason": string }; Returns: undefined
                           },
"decision_message_send":
{ Args: { "p_draft": string,"p_text": string }; Returns: string
                           },
"decision_register":
{ Args: { "p_claim"?: string,"p_justification": string,"p_kind": string,"p_review"?: string,"p_ticket": string,"p_value_brl"?: number }; Returns: string
                           },
"decisions_today":
{ Args: { "p_org": string }; Returns: {
              "assigned_to": string,"assignee_name": string,"breached": boolean,"claim_status": string,"department": string,"due_at": string,"escalated_to": string,"has_review": boolean,"pct": number,"priority": string,"protocol_number": string,"status": string,"ticket_id": string,"title": string
            }[]
                           },
"department_set_escalation":
{ Args: { "p_chain": (string)[],"p_department": string }; Returns: undefined
                           },
"diagnosis_save":
{ Args: { "p_category": string,"p_hypotheses": Json,"p_next": string,"p_preliminary"?: boolean,"p_summary": string,"p_ticket": string }; Returns: string
                           },
"document_discrepancy_create":
{ Args: { "p_description": string,"p_expected"?: string,"p_field": string,"p_found"?: string,"p_model"?: string,"p_page"?: number,"p_version": string }; Returns: string
                           },
"document_discrepancy_resolve":
{ Args: { "p_id": string,"p_resolution": string }; Returns: undefined
                           },
"document_register":
{ Args: { "p_audience"?: string,"p_department"?: string,"p_doc_type"?: string,"p_document"?: string,"p_family"?: string,"p_file_name": string,"p_firmware_range"?: string,"p_language"?: string,"p_manufacturer"?: string,"p_mime_type": string,"p_model_ids"?: (string)[],"p_org": string,"p_power_range"?: string,"p_sha256": string,"p_size_bytes": number,"p_title"?: string }; Returns: {
              "document_id": string,"duplicate_of": string,"storage_path": string,"version": number,"version_id": string
            }[]
                           },
"document_version_confirm":
{ Args: { "p_ok": boolean,"p_version": string }; Returns: undefined
                           },
"document_version_reprocess":
{ Args: { "p_version": string }; Returns: undefined
                           },
"document_version_review":
{ Args: { "p_decision": string,"p_note"?: string,"p_version": string }; Returns: undefined
                           },
"equipment_assign":
{ Args: { "p_customer": string,"p_equipment": string,"p_reason": string }; Returns: string
                           },
"evidence_request_close":
{ Args: { "p_attachment": string,"p_cancel"?: boolean,"p_request": string }; Returns: undefined
                           },
"evidence_request_create":
{ Args: { "p_reason": string,"p_ticket": string,"p_type": string }; Returns: string
                           },
"evidence_review_confirm":
{ Args: { "p_attachment": string,"p_contains_credential": boolean,"p_detected_type": string,"p_fields": Json,"p_legibility": string,"p_note"?: string }; Returns: string
                           },
"feedback_register":
{ Args: { "p_channel": string,"p_comment"?: string,"p_score": number,"p_ticket": string }; Returns: string
                           },
"hook_mfa_verification_attempt":
{ Args: { "event": Json }; Returns: Json
                           },
"hook_password_verification_attempt":
{ Args: { "event": Json }; Returns: Json
                           },
"indicators":
{ Args: { "p_from": string,"p_org": string,"p_to": string }; Returns: Json
                           },
"knowledge_publish":
{ Args: { "p_article": string,"p_version": number }; Returns: undefined
                           },
"knowledge_save":
{ Args: { "p_article"?: string,"p_audience"?: string,"p_body_md": string,"p_change_note"?: string,"p_department"?: string,"p_family"?: string,"p_kind"?: string,"p_model_ids"?: (string)[],"p_org": string,"p_slug"?: string,"p_sources"?: Json,"p_structured"?: Json,"p_title": string }; Returns: {
              "article_id": string,"version": number
            }[]
                           },
"knowledge_unpublish":
{ Args: { "p_article": string,"p_reason": string }; Returns: undefined
                           },
"legal_deadline_mark_met":
{ Args: { "p_deadline": string,"p_reason": string }; Returns: undefined
                           },
"maintenance_cancel":
{ Args: { "p_reason": string,"p_schedule": string }; Returns: undefined
                           },
"maintenance_plan_approve":
{ Args: { "p_plan": string }; Returns: number
                           },
"maintenance_plan_save":
{ Args: { "p_code": string,"p_family": string,"p_model": string,"p_name": string,"p_notify_days"?: number,"p_org": string,"p_periodicity_days": number,"p_source_document_version": string,"p_source_page": number,"p_tasks": Json }; Returns: string
                           },
"maintenance_record_register":
{ Args: { "p_equipment": string,"p_notes": string,"p_parts"?: Json,"p_performed_at"?: string,"p_plan": string,"p_tasks": Json,"p_ticket"?: string }; Returns: string
                           },
"member_set_active":
{ Args: { "p_active": boolean,"p_membership": string }; Returns: undefined
                           },
"member_set_departments":
{ Args: { "p_department_ids": (string)[],"p_membership": string }; Returns: undefined
                           },
"member_set_roles":
{ Args: { "p_membership": string,"p_role_codes": (string)[] }; Returns: undefined
                           },
"mfa_recovery_decide":
{ Args: { "p_approve": boolean,"p_reason": string,"p_request": string,"p_verification": string }; Returns: undefined
                           },
"mfa_recovery_request":
{ Args: { "p_org": string,"p_reason": string,"p_target": string }; Returns: string
                           },
"mfa_recovery_request_self":
{ Args: { "p_reason": string }; Returns: string
                           },
"model_open_discrepancies":
{ Args: { "p_family"?: string,"p_model"?: string,"p_org": string }; Returns: {
              "description": string,"doc_version": number,"document_title": string,"field": string,"id": string,"page": number
            }[]
                           },
"model_specification_set_status":
{ Args: { "p_spec": string,"p_status": string }; Returns: undefined
                           },
"my_permissions":
{ Args: { "p_org": string }; Returns: (string)[]
                           },
"my_security_status":
{ Args: { "p_org": string }; Returns: Json
                           },
"ops_dlq_requeue":
{ Args: { "p_limit"?: number,"p_org": string,"p_queue": string }; Returns: number
                           },
"ops_queue_health":
{ Args: { "p_org": string }; Returns: {
              "dead": number,"oldest_seconds": number,"pending": number,"queue": string
            }[]
                           },
"ops_worker_heartbeat":
{ Args: { "p_org": string }; Returns: string
                           },
"org_staff_directory":
{ Args: { "p_org": string }; Returns: {
              "full_name": string,"profile_id": string,"role_codes": (string)[]
            }[]
                           },
"part_compatibility_set":
{ Args: { "p_compatible": boolean,"p_firmware_max"?: string,"p_firmware_min"?: string,"p_model": string,"p_part": string,"p_source"?: string }; Returns: undefined
                           },
"part_replacement_register":
{ Args: { "p_cost"?: number,"p_equipment": string,"p_lot"?: string,"p_part": string,"p_reason": string,"p_serial_installed"?: string,"p_serial_removed"?: string,"p_ticket"?: string,"p_visit"?: string }; Returns: string
                           },
"part_save":
{ Args: { "p_active"?: boolean,"p_code": string,"p_family": string,"p_mpn"?: string,"p_name": string,"p_notes"?: string,"p_org": string }; Returns: string
                           },
"portal_attachment_register":
{ Args: { "p_description"?: string,"p_file_name": string,"p_mime_type": string,"p_size_bytes": number,"p_ticket": string }; Returns: {
              "attachment_id": string,"bucket": string,"storage_path": string
            }[]
                           },
"portal_feedback_submit":
{ Args: { "p_comment"?: string,"p_score": number,"p_ticket": string }; Returns: string
                           },
"portal_send_message":
{ Args: { "p_body": string }; Returns: Json
                           },
"report_request":
{ Args: { "p_ticket": string }; Returns: string
                           },
"rma_advance":
{ Args: { "p_accepted_by"?: string,"p_note"?: string,"p_photos"?: (string)[],"p_rma": string,"p_to": string,"p_tracking"?: string }; Returns: undefined
                           },
"rma_open":
{ Args: { "p_decision": string,"p_logistics"?: Json,"p_logistics_cost"?: number,"p_ticket": string }; Returns: string
                           },
"search_global":
{ Args: { "p_limit"?: number,"p_org": string,"p_query": string }; Returns: {
              "id": string,"kind": string,"rank": number,"subtitle": string,"title": string
            }[]
                           },
"search_knowledge":
{ Args: { "p_family"?: string,"p_include_unapproved"?: boolean,"p_limit"?: number,"p_model"?: string,"p_org": string,"p_query": string,"p_query_embedding"?: string }; Returns: {
              "approved": boolean,"audience": string,"doc_version": number,"excerpt": string,"open_discrepancies": number,"page_from": number,"page_to": number,"parent_id": string,"score": number,"section_path": (string)[],"source_id": string,"source_kind": string,"title": string
            }[]
                           },
"security_event_log":
{ Args: { "p_detail"?: Json,"p_type": string }; Returns: undefined
                           },
"security_members_status":
{ Args: { "p_org": string }; Returns: {
              "email": string,"fatores": number,"full_name": string,"mfa_obrigatorio": boolean,"profile_id": string,"roles": (string)[],"ultimo_acesso": string,"ultimo_bloqueio": string
            }[]
                           },
"security_mfa_enforcement_set":
{ Args: { "p_enforced": boolean,"p_org": string,"p_reason": string }; Returns: undefined
                           },
"security_settings_update":
{ Args: { "p_minutes": number,"p_org": string,"p_roles": (string)[],"p_threshold": number }; Returns: undefined
                           },
"service_order_close":
{ Args: { "p_order": string,"p_reason"?: string,"p_status": string }; Returns: undefined
                           },
"service_order_open":
{ Args: { "p_decision": string,"p_description": string,"p_ticket": string,"p_type": string }; Returns: string
                           },
"sla_overview":
{ Args: { "p_org": string }; Returns: Json
                           },
"sla_policy_publish":
{ Args: { "p_department"?: string,"p_milestones": Json,"p_org": string,"p_priority": string }; Returns: string
                           },
"technical_review_sign":
{ Args: { "p_claim"?: string,"p_conclusion": string,"p_evidence"?: (string)[],"p_justification": string,"p_next_action": string,"p_references"?: Json,"p_ticket": string }; Returns: string
                           },
"technician_save":
{ Args: { "p_active"?: boolean,"p_notes"?: string,"p_org": string,"p_profile": string,"p_qualifications": Json,"p_regions": (string)[],"p_specialties": (string)[] }; Returns: string
                           },
"ticket_add_note":
{ Args: { "p_text": string,"p_ticket": string }; Returns: undefined
                           },
"ticket_assign":
{ Args: { "p_assignee": string,"p_reason"?: string,"p_ticket": string }; Returns: undefined
                           },
"ticket_change_status":
{ Args: { "p_reason"?: string,"p_ticket": string,"p_to": string }; Returns: number
                           },
"ticket_link":
{ Args: { "p_kind": string,"p_related": string,"p_ticket": string }; Returns: undefined
                           },
"ticket_open":
{ Args: { "p_category"?: string,"p_channel"?: string,"p_classification": string,"p_contact"?: string,"p_customer"?: string,"p_department_code": string,"p_description"?: string,"p_equipment"?: string,"p_first_manifestation_at"?: string,"p_org": string,"p_priority"?: string,"p_title": string }; Returns: {
              "protocol_number": string,"ticket_id": string
            }[]
                           },
"ticket_set_priority":
{ Args: { "p_priority": string,"p_reason": string,"p_ticket": string }; Returns: undefined
                           },
"ticket_update_details":
{ Args: { "p_category"?: string,"p_classification"?: string,"p_customer"?: string,"p_department_code"?: string,"p_description"?: string,"p_equipment"?: string,"p_ticket": string,"p_title"?: string }; Returns: undefined
                           },
"upload_policy_update":
{ Args: { "p_category": string,"p_enabled": boolean,"p_max_mb": number,"p_org": string }; Returns: undefined
                           },
"visit_cancel":
{ Args: { "p_reason": string,"p_status": string,"p_visit": string }; Returns: undefined
                           },
"visit_check_in":
{ Args: { "p_location"?: Json,"p_visit": string }; Returns: undefined
                           },
"visit_check_out":
{ Args: { "p_checklist_run"?: string,"p_outcome": string,"p_report": string,"p_visit": string }; Returns: undefined
                           },
"visit_schedule":
{ Args: { "p_end": string,"p_extra_qualifications"?: (string)[],"p_order": string,"p_start": string,"p_technician": string }; Returns: string
                           },
"warranty_claim_cancel":
{ Args: { "p_claim": string,"p_reason": string }; Returns: undefined
                           },
"warranty_claim_open":
{ Args: { "p_install_date"?: string,"p_purchase_date"?: string,"p_relationship"?: string,"p_ticket": string }; Returns: string
                           },
"warranty_claim_refresh":
{ Args: { "p_claim": string }; Returns: Json
                           },
"warranty_claim_update":
{ Args: { "p_claim": string,"p_install_date": string,"p_purchase_date": string,"p_relationship": string }; Returns: Json
                           },
"warranty_policy_approve":
{ Args: { "p_legal_reviewer"?: string,"p_policy": string }; Returns: undefined
                           },
"warranty_policy_save":
{ Args: { "p_code": string,"p_conditions": Json,"p_duration_months": number,"p_family": string,"p_kind": string,"p_model": string,"p_name": string,"p_notes": string,"p_org": string,"p_valid_from": string,"p_valid_to": string }; Returns: string
                           },
"webhook_ingest":
{ Args: { "p_external_id": string,"p_kind": string,"p_org"?: string,"p_payload": Json,"p_provider": string,"p_signature_valid": boolean }; Returns: Json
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
