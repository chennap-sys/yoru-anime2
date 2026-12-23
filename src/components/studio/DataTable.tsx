'use client'
import type { ReactNode } from 'react'

interface Column<T> { key: keyof T; label: string; render?: (value: T[keyof T], row: T) => ReactNode }
interface DataTableProps<T extends { id: number | string }> { columns: Column<T>[]; data: T[]; actions?: (row: T) => ReactNode }
export function DataTable<T extends { id: number | string }>({ columns, data, actions }: DataTableProps<T>) {
  return (
    <div className="overflow-x-auto rounded-xl border border-white/10">
      <table className="w-full text-sm text-white">
        <thead className="bg-white/5">
          <tr>{columns.map(c => <th key={String(c.key)} className="px-4 py-3 text-left text-white/60 font-medium">{c.label}</th>)}{actions && <th className="px-4 py-3 text-right text-white/60 font-medium">Actions</th>}</tr>
        </thead>
        <tbody>{data.map(row => (
          <tr key={row.id} className="border-t border-white/5 hover:bg-white/5 transition">
            {columns.map(c => <td key={String(c.key)} className="px-4 py-3">{c.render ? c.render(row[c.key], row) : String(row[c.key] ?? '')}</td>)}
            {actions && <td className="px-4 py-3 text-right">{actions(row)}</td>}
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}
