import { AlertCircle, ArrowDown, ArrowUp, LoaderCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { direction, percent } from '../format'
import { modeLabel } from '../api'
import type { Mode, Timing } from '../types'

export function PageHeader({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="page-header">
    <div><h1>{title}</h1><p>{description}</p></div>
    {children && <div className="page-actions">{children}</div>}
  </div>
}

export function Change({ value, pill = false }: { value: number; pill?: boolean }) {
  return <span className={`change ${direction(value)} ${pill ? 'change-pill' : ''}`}>
    {pill && (value > 0 ? <ArrowUp size={12} /> : value < 0 && <ArrowDown size={12} />)}
    {percent(value)}
  </span>
}

export function SourceTag({ mode, timing }: { mode: Mode; timing?: Timing }) {
  return <span className={`source-tag ${mode}`}>{modeLabel(mode, timing)}</span>
}

export function Notice({ message }: { message: string }) {
  return <div className="notice" role="status"><AlertCircle size={16} />{message}</div>
}

export function Empty({ text, loading = false }: { text: string; loading?: boolean }) {
  return <div className="empty" role="status">{loading && <LoaderCircle size={19} className="spin" />}{text}</div>
}
