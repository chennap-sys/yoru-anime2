// ============================================================
// YORU — Audit Log Writer
// Writes admin operation records via the service-role client
// Requirements: 10.5, 13.5, 14.2
// ============================================================

import { createServiceRoleClient } from '@/lib/supabase/server'

export type AuditAction = 'create' | 'update' | 'delete'

export interface AuditLogEntry {
  adminId:   string
  tableName: string
  action:    AuditAction
  rowId?:    string
  payload?:  Record<string, unknown>
}

/** Fields that should never appear in audit log payloads */
const SENSITIVE_FIELDS = new Set([
  'password', 'password_hash', 'token', 'access_token',
  'refresh_token', 'secret', 'api_key', 'service_role_key',
])

function redactSensitive(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k,
      SENSITIVE_FIELDS.has(k.toLowerCase()) ? '[REDACTED]' : v,
    ])
  )
}

/**
 * Writes a single audit log entry.
 * Uses the service-role client to bypass RLS — audit_logs has no INSERT policy
 * for regular users, so direct writes must go through service_role.
 * Failures are logged to stderr but do NOT throw — they must not interrupt the
 * primary operation.
 */
export async function writeAuditLog(entry: AuditLogEntry): Promise<void> {
  try {
    const supabase = createServiceRoleClient()

    const payload = entry.payload ? redactSensitive(entry.payload) : undefined

    const { error } = await supabase.from('audit_logs').insert({
      admin_id:   entry.adminId,
      table_name: entry.tableName,
      action:     entry.action,
      row_id:     entry.rowId ?? null,
      payload:    payload ?? null,
    })

    if (error) {
      console.error('[YORU audit] Failed to write audit log:', error.message)
    }
  } catch (err) {
    console.error('[YORU audit] Unexpected error writing audit log:', err)
  }
}
