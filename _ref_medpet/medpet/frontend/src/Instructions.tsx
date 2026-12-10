import { useState, useEffect, useId, useRef } from 'react'
import ThemeToggle from './components/ThemeToggle'
import './Instructions.css'

interface Instruction {
  id: string
  name: string
  instruction: string
}

interface FormState {
  name: string
  instruction: string
}

interface FormErrors {
  name?: string
  instruction?: string
}

function validate(values: FormState): FormErrors {
  const errors: FormErrors = {}
  if (!values.name.trim()) errors.name = 'Nome é obrigatório'
  else if (values.name.length > 255) errors.name = 'Máximo de 255 caracteres'
  if (!values.instruction.trim()) errors.instruction = 'Instrução é obrigatória'
  else if (values.instruction.length > 1500) errors.instruction = 'Máximo de 1500 caracteres'
  return errors
}

function authHeaders() {
  const token = localStorage.getItem('access_token')
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
}

const AlertIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" color="var(--mp-error)">
    <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
)

const PlusIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
  </svg>
)

const EditIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
)

const TrashIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </svg>
)

const CloseIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
  </svg>
)

const SearchIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
  </svg>
)

const XIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 6 6 18" /><path d="m6 6 12 12" />
  </svg>
)

const ArrowUpDownIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" />
  </svg>
)

const ClockIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
  </svg>
)

const AZIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="M20 8h-5"/><path d="M15 10V6.5a2.5 2.5 0 0 1 5 0V10"/><path d="M15 14h5l-5 6h5"/>
  </svg>
)

const ZAIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="M15 4h5l-5 6h5"/><path d="M15 20v-3.5a2.5 2.5 0 0 1 5 0V20"/><path d="M15 18h5"/>
  </svg>
)

const HistoryIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>
  </svg>
)

interface EmptyIconProps {
  className?: string
}

const EmptyIcon = ({ className }: EmptyIconProps) => (
  <svg className={className} width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" color="var(--mp-muted)" style={{ opacity: 0.4 }}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" />
    <polyline points="10 9 9 9 8 9" />
  </svg>
)

interface ModalProps {
  open: boolean
  editing: Instruction | null
  onClose: () => void
  onSaved: (item: Instruction) => void
}

function InstructionModal({ open, editing, onClose, onSaved }: ModalProps) {
  const nameId = useId()
  const instructionId = useId()

  const [values, setValues] = useState<FormState>({ name: '', instruction: '' })
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [apiError, setApiError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open) {
      setValues(editing ? { name: editing.name, instruction: editing.instruction } : { name: '', instruction: '' })
      setTouched({})
      setApiError(null)
    }
  }, [open, editing])

  const errors = validate(values)
  const hasErrors = Object.keys(errors).length > 0

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setValues(prev => ({ ...prev, [e.target.name]: e.target.value }))
    setApiError(null)
  }

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setTouched(prev => ({ ...prev, [e.target.name]: true }))
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setTouched({ name: true, instruction: true })
    if (hasErrors) return

    setLoading(true)
    setApiError(null)

    try {
      const url = editing ? `/api/instruction/${editing.id}` : '/api/instruction/'
      const method = editing ? 'PUT' : 'POST'

      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify(values),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.detail ?? 'Erro ao salvar instrução.')
      }

      const saved: Instruction = await res.json()
      onSaved(saved)
      onClose()
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : 'Erro inesperado.')
    } finally {
      setLoading(false)
    }
  }

  if (!open) return null

  return (
    <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal-box-v2" role="dialog" aria-modal="true">
        <div className="modal-header">
          <h2>{editing ? 'Editar Instrução' : 'Nova Instrução'}</h2>
          <button className="modal-close" onClick={onClose} aria-label="Fechar">
            <CloseIcon />
          </button>
        </div>

        {apiError && (
          <div className="api-error" role="alert">
            <AlertIcon />
            <p>{apiError}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="field">
            <input
              id={nameId}
              name="name"
              type="text"
              placeholder=" "
              value={values.name}
              onChange={handleChange}
              onBlur={handleBlur}
              className={touched.name && errors.name ? 'has-error' : ''}
              disabled={loading}
            />
            <label htmlFor={nameId}>Nome</label>
            {touched.name && errors.name && (
              <p className="field-error" role="alert"><AlertIcon />{errors.name}</p>
            )}
          </div>

          <div className="field">
            <textarea
              id={instructionId}
              name="instruction"
              placeholder=" "
              rows={6}
              value={values.instruction}
              onChange={handleChange}
              onBlur={handleBlur}
              className={touched.instruction && errors.instruction ? 'has-error' : ''}
              disabled={loading}
            />
            <label htmlFor={instructionId}>Instrução</label>
            <div className="field-footer">
              {touched.instruction && errors.instruction ? (
                <p className="field-error" role="alert"><AlertIcon />{errors.instruction}</p>
              ) : <div />}
              <span className="char-count">{values.instruction.length}/1500</span>
            </div>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={loading}>
              Cancelar
            </button>
            <button type="submit" className="btn-primary" disabled={loading} aria-busy={loading}>
              {loading ? (
                <><span className="btn-spinner" aria-hidden="true" />{editing ? 'Salvando…' : 'Criando…'}</>
              ) : (
                editing ? 'Salvar' : 'Criar'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

interface DeleteDialogProps {
  item: Instruction | null
  onClose: () => void
  onDeleted: (id: string) => void
}

function DeleteDialog({ item, onClose, onDeleted }: DeleteDialogProps) {
  const [loading, setLoading] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)

  useEffect(() => {
    if (item) setApiError(null)
  }, [item])

  const handleDelete = async () => {
    if (!item) return
    setLoading(true)
    try {
      const res = await fetch(`/api/instruction/${item.id}`, {
        method: 'DELETE',
        headers: authHeaders(),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.detail ?? 'Erro ao excluir.')
      }
      onDeleted(item.id)
      onClose()
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : 'Erro inesperado.')
    } finally {
      setLoading(false)
    }
  }

  if (!item) return null

  return (
    <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal-box modal-box--sm" role="dialog" aria-modal="true">
        <div className="modal-header">
          <h2>Excluir Instrução</h2>
          <button className="modal-close" onClick={onClose} aria-label="Fechar"><CloseIcon /></button>
        </div>
        <p className="delete-confirm-text">
          Tem certeza que deseja excluir <strong>"{item.name}"</strong>? Esta ação não pode ser desfeita.
        </p>
        {apiError && (
          <div className="api-error" role="alert">
            <AlertIcon /><p>{apiError}</p>
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={loading}>
            Cancelar
          </button>
          <button type="button" className="btn-danger" onClick={handleDelete} disabled={loading} aria-busy={loading}>
            {loading ? <><span className="btn-spinner btn-spinner--dark" aria-hidden="true" />Excluindo…</> : 'Excluir'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function Instructions() {
  const [items, setItems] = useState<Instruction[]>([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Instruction | null>(null)
  const [deleting, setDeleting] = useState<Instruction | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [searchExpanded, setSearchExpanded] = useState(false)
  const [sortBy, setSortBy] = useState<'recent' | 'oldest' | 'alpha-asc' | 'alpha-desc'>('recent')
  const [sortOpen, setSortOpen] = useState(false)

  const searchRef = useRef<HTMLDivElement>(null)
  const sortRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchExpanded(false)
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) setSortOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    fetchInstructions()
  }, [])

  const fetchInstructions = async () => {
    setLoading(true)
    setFetchError(null)
    try {
      const res = await fetch('/api/instruction/', { headers: authHeaders() })
      if (!res.ok) {
        if (res.status === 401) {
          window.location.href = '/login'
          return
        }
        throw new Error('Erro ao carregar instruções.')
      }
      const data: Instruction[] = await res.json()
      setItems(data)
    } catch (err: unknown) {
      setFetchError(err instanceof Error ? err.message : 'Erro inesperado.')
    } finally {
      setLoading(false)
    }
  }

  const handleSaved = (saved: Instruction) => {
    setItems(prev => {
      const idx = prev.findIndex(i => i.id === saved.id)
      if (idx >= 0) {
        const updated = [...prev]
        updated[idx] = saved
        return updated
      }
      return [saved, ...prev]
    })
  }

  const handleDeleted = (id: string) => {
    setItems(prev => prev.filter(i => i.id !== id))
  }

  const openCreate = () => { setEditing(null); setModalOpen(true) }
  const openEdit = (item: Instruction) => { setEditing(item); setModalOpen(true) }

  const filteredAndSortedInstructions = items
    .filter(item => {
      const q = searchQuery.toLowerCase()
      return item.name.toLowerCase().includes(q) || item.instruction.toLowerCase().includes(q)
    })
    .sort((a, b) => {
      if (sortBy === 'alpha-asc') return a.name.localeCompare(b.name)
      if (sortBy === 'alpha-desc') return b.name.localeCompare(a.name)
      // Note: Instruction model might not have created_at yet in types, but backend usually provides it
      // Using IDs as fallback if created_at is missing for chronological sort
      if (sortBy === 'oldest' || sortBy === 'recent') {
        const idA = parseInt(a.id) || 0
        const idB = parseInt(b.id) || 0
        if (sortBy === 'oldest') return idA - idB
        return idB - idA
      }
      return 0
    })

  const SORT_OPTIONS = [
    { key: 'recent', label: 'Data (Mais recentes)', icon: <ClockIcon /> },
    { key: 'oldest', label: 'Data (Mais antigas)', icon: <HistoryIcon /> },
    { key: 'alpha-asc', label: 'Nome (A-Z)', icon: <AZIcon /> },
    { key: 'alpha-desc', label: 'Nome (Z-A)', icon: <ZAIcon /> },
  ] as const

  const activeSortOption = SORT_OPTIONS.find(opt => opt.key === sortBy)

  return (
    <div className="instr-page">
      <div className="instr-topbar">
        <a href="/" className="instr-brand">
          <svg className="instr-brand-icon" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="36" height="36" rx="9" fill="rgba(255,255,255,0.1)" />
            <ellipse cx="12" cy="10" rx="4.5" ry="5.5" fill="rgba(255,255,255,0.7)" />
            <ellipse cx="24" cy="10" rx="4.5" ry="5.5" fill="rgba(255,255,255,0.7)" />
            <ellipse cx="18" cy="21" rx="8" ry="7.5" fill="rgba(255,255,255,0.85)" />
            <rect x="15.5" y="17" width="5" height="9" rx="1.5" fill="var(--mp-forest)" />
            <rect x="13.5" y="19.5" width="9" height="4" rx="1.5" fill="var(--mp-forest)" />
          </svg>
          <span className="instr-brand-name">MedPet</span>
        </a>
        <div className="instr-topbar-right">
          <ThemeToggle />
        </div>
      </div>

      <main className="instr-main">
        <div className="instr-header">
          <div>
            <h1 className="instr-title">Instruções</h1>
            <p className="instr-subtitle">Gerencie suas instruções para prescrições</p>
          </div>
          <div className="presc-header-actions">
            <div className="sort-wrapper" ref={searchRef}>
              <button 
                className={`btn-sort btn-search-toggle ${searchQuery ? 'btn-sort--active' : ''}`} 
                onClick={() => {
                  setSearchExpanded(o => !o)
                  if (!searchExpanded) setTimeout(() => searchInputRef.current?.focus(), 50)
                }} 
                aria-label="Pesquisar"
              >
                <SearchIcon />
              </button>
              
              {searchExpanded && (
                <div className="sort-dropdown search-dropdown">
                  <div className="search-input-wrapper">
                    <SearchIcon />
                    <input 
                      ref={searchInputRef}
                      type="text" 
                      placeholder="Buscar por nome ou texto..." 
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="search-input"
                    />
                    {searchQuery && (
                      <button className="search-clear-btn" onClick={() => {
                        setSearchQuery('')
                        searchInputRef.current?.focus()
                      }}>
                        <XIcon />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="sort-wrapper" ref={sortRef}>
              <button className="btn-sort" onClick={() => setSortOpen(o => !o)}>
                {activeSortOption?.icon}
                {activeSortOption?.label}
              </button>
              {sortOpen && (
                <ul className="sort-dropdown">
                  {SORT_OPTIONS.map(opt => (
                    <li key={opt.key}>
                      <button
                        className={`sort-option${sortBy === opt.key ? ' sort-option--active' : ''}`}
                        onClick={() => { setSortBy(opt.key); setSortOpen(false) }}
                      >
                        {opt.icon}
                        {opt.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button className="btn-primary btn-primary--icon" onClick={openCreate}>
              <PlusIcon />
              Nova Instrução
            </button>
          </div>
        </div>

        {fetchError && (
          <div className="api-error api-error--block" role="alert">
            <AlertIcon /><p>{fetchError}</p>
            <button className="retry-btn" onClick={fetchInstructions}>Tentar novamente</button>
          </div>
        )}

        {loading ? (
          <div className="instr-loading">
            <div className="loader-ring" aria-label="Carregando" />
          </div>
        ) : !fetchError && items.length === 0 ? (
          <div className="instr-empty">
            <EmptyIcon />
            <p className="instr-empty-title">Nenhuma instrução ainda</p>
            <p className="instr-empty-sub">Crie sua primeira instrução para usar em prescrições</p>
            <button className="btn-primary btn-primary--icon" onClick={openCreate}>
              <PlusIcon />Nova Instrução
            </button>
          </div>
        ) : (
          <>
            <div className="instr-grid">
              {filteredAndSortedInstructions.map(item => (
                <div key={item.id} className="instr-card">
                  <div className="instr-card-body">
                    <h3 className="instr-card-name">{item.name}</h3>
                    <p className="instr-card-text">{item.instruction}</p>
                  </div>
                  <div className="instr-card-actions">
                    <button className="icon-btn icon-btn--edit" onClick={() => openEdit(item)} aria-label="Editar">
                      <EditIcon />
                      Editar
                    </button>
                    <button className="icon-btn icon-btn--delete" onClick={() => setDeleting(item)} aria-label="Excluir">
                      <TrashIcon />
                      Excluir
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {filteredAndSortedInstructions.length === 0 && searchQuery && (
              <div className="instr-empty">
                <EmptyIcon />
                <p className="instr-empty-title">Nenhum resultado</p>
                <p className="instr-empty-sub">Não encontramos nada para "{searchQuery}"</p>
                <button className="btn-secondary" onClick={() => setSearchQuery('')}>Limpar busca</button>
              </div>
            )}
          </>
        )}
      </main>

      <InstructionModal
        open={modalOpen}
        editing={editing}
        onClose={() => setModalOpen(false)}
        onSaved={handleSaved}
      />

      <DeleteDialog
        item={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={handleDeleted}
      />
    </div>
  )
}
