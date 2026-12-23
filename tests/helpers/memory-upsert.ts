// ============================================================
// YORU — In-memory upsert table for property tests
// Reproduces the semantics of Supabase `.upsert(row, { onConflict })`
// without any network access: a row whose conflict keys match an
// existing row replaces it (merged onto the stored row, preserving
// columns such as id/created_at that the new row omits), otherwise
// the row is appended.
// ============================================================

export class MemoryTable<Row extends Record<string, unknown>> {
  private rows: Row[] = []

  /**
   * Upserts `row` against the given conflict keys.
   * Returns the table itself to allow chaining.
   */
  upsert(row: Row, conflictKeys: Array<keyof Row>): MemoryTable<Row> {
    const index = this.rows.findIndex((existing) =>
      conflictKeys.every((key) => existing[key] === row[key])
    )
    if (index === -1) {
      this.rows.push(row)
    } else {
      this.rows[index] = { ...this.rows[index], ...row }
    }
    return this
  }

  /** Snapshot of all stored rows (insertion order). */
  all(): Row[] {
    return [...this.rows]
  }

  /** Number of stored rows. */
  count(): number {
    return this.rows.length
  }

  /** First row matching the predicate, if any. */
  find(predicate: (row: Row) => boolean): Row | undefined {
    return this.rows.find(predicate)
  }
}
