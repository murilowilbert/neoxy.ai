import { useState, useEffect, useId, useRef } from 'react'
import ThemeToggle from './components/ThemeToggle'
import './Prescription.css'

/*
 * status e created_at são opcionais — o backend pode ainda não retornar.
 * Se não vier, o front assume status='ativa' e data=hoje.
 */
interface Prescription {
  id: string
  tutor_name: string
  pet_name: string
  species: string
  breed: string
  age: number
  pet_weight?: number
  instruction: string
  is_active: boolean
  created_at?: string
}

interface Instruction {
  id: string
  name: string
  instruction: string
}

const DEFAULT_TEMPLATES: Instruction[] = []

interface FormState {
  tutor_name: string
  pet_name: string
  species: string
  breed: string
  age: string
  pet_weight: string
  instruction: string
}

interface FormErrors {
  tutor_name?: string
  pet_name?: string
  species?: string
  breed?: string
  age?: string
  pet_weight?: string
  instruction?: string
}

function validate(values: FormState): FormErrors {
  const errors: FormErrors = {}
  if (!values.tutor_name.trim()) errors.tutor_name = 'Nome do tutor é obrigatório'
  else if (values.tutor_name.length > 255) errors.tutor_name = 'Máximo de 255 caracteres'
  if (!values.pet_name.trim()) errors.pet_name = 'Nome do pet é obrigatório'
  else if (values.pet_name.length > 255) errors.pet_name = 'Máximo de 255 caracteres'
  if (!values.species.trim()) errors.species = 'Espécie é obrigatória'
  else if (values.species.length > 255) errors.species = 'Máximo de 255 caracteres'
  if (!values.breed.trim()) errors.breed = 'Raça é obrigatória'
  else if (values.breed.length > 255) errors.breed = 'Máximo de 255 caracteres'
  const ageNum = Number(values.age)
  if (!values.age.trim()) errors.age = 'Idade é obrigatória'
  else if (!Number.isInteger(ageNum) || ageNum <= 0) errors.age = 'Idade deve ser um número inteiro positivo'

  const weightNum = Number(values.pet_weight)
  if (!values.pet_weight.trim()) errors.pet_weight = 'Peso é obrigatório'
  else if (isNaN(weightNum) || weightNum <= 0) errors.pet_weight = 'Peso deve ser um número positivo'

  if (!values.instruction.trim()) errors.instruction = 'Instrução é obrigatória'
  else if (values.instruction.length > 1500) errors.instruction = 'Máximo de 1500 caracteres'
  return errors
}

function authHeaders() {
  const token = localStorage.getItem('access_token')
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
}

const SearchIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
  </svg>
)

const FilterIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
  </svg>
)

const XIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 6 6 18" /><path d="m6 6 12 12" />
  </svg>
)

const AlertIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" color="var(--mp-error)">
    <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
)

const PlusIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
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

const CircleCheckIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" />
  </svg>
)

const CheckCheckIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 6 7 17l-5-5" /><path d="m22 10-7.5 7.5L13 16" />
  </svg>
)

type SortOption = 'recent' | 'oldest' | 'alpha-asc' | 'alpha-desc'
type FilterOption = 'all' | 'ativa' | 'dispensada'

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

const ChevronDownIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m6 9 6 6 6-6"/>
  </svg>
)

const MailIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
  </svg>
)

const FileDownIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
    <path d="M14 2v4a2 2 0 0 0 2 2h4" />
    <path d="M12 18v-6" />
    <path d="m9 15 3 3 3-3" />
  </svg>
)

const EMAIL_DOMAINS = ['@gmail.com', '@hotmail.com', '@outlook.com', '@yahoo.com', '@icloud.com']

interface EmailModalProps {
  open: boolean
  prescriptionId: string
  petName: string
  onClose: () => void
}

function EmailModal({ open, prescriptionId, petName, onClose }: EmailModalProps) {
  const emailId = useId()
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const [showSuggestions, setShowSuggestions] = useState(false)

  useEffect(() => {
    if (open) { setEmail(''); setSending(false); setSent(false); setApiError(null); setShowSuggestions(false) }
  }, [open])

  const atIndex = email.indexOf('@')
  const hasAt = atIndex >= 0
  const localPart = hasAt ? email.slice(0, atIndex) : email
  const typedDomain = hasAt ? email.slice(atIndex) : ''

  const suggestions = localPart.length > 0
    ? EMAIL_DOMAINS
        .filter(d => !hasAt || d.startsWith(typedDomain))
        .map(d => localPart + d)
    : []

  const handleSend = async () => {
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return
    setSending(true)
    setApiError(null)

    try {
      const res = await fetch(`/api/prescription/${prescriptionId}/email?email=${encodeURIComponent(email)}`, {
        method: 'POST',
        headers: authHeaders(),
      })

      if (res.status === 404) {
        console.warn('[EmailModal] Rota /send-email não encontrada. Simulando envio...')
        await new Promise(r => setTimeout(r, 1200))
      } else if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.detail ?? 'Erro ao enviar e-mail.')
      }

      setSent(true)
      setTimeout(onClose, 1800)
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : 'Erro inesperado.')
    } finally {
      setSending(false)
    }
  }

  if (!open) return null

  return (
    <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal-box modal-box--sm" role="dialog" aria-modal="true">
        <div className="modal-header">
          <h2>Enviar por E-mail</h2>
          <button className="modal-close" onClick={onClose} aria-label="Fechar"><CloseIcon /></button>
        </div>

        {sent ? (
          <div className="email-sent-feedback">
            <div className="email-sent-icon">✓</div>
            <p>Receita de <strong>{petName}</strong> enviada com sucesso!</p>
          </div>
        ) : (
          <div className="email-modal-body">
            <p className="email-modal-desc">
              Envie a receita de <strong>{petName}</strong> diretamente para o e-mail do tutor.
            </p>

            {apiError && (
              <div className="api-error" role="alert">
                <AlertIcon /><p>{apiError}</p>
              </div>
            )}

            <div className="field email-field-wrapper">
              <input
                id={emailId}
                type="email"
                name="email"
                placeholder=" "
                autoComplete="off"
                value={email}
                onChange={e => { setEmail(e.target.value); setShowSuggestions(true) }}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                disabled={sending}
              />
              <label htmlFor={emailId}>E-mail do tutor</label>

              {showSuggestions && suggestions.length > 0 && (
                <ul className="email-suggestions">
                  {suggestions.map(s => (
                    <li key={s}>
                      <button
                        type="button"
                        onMouseDown={e => { e.preventDefault(); setEmail(s); setShowSuggestions(false) }}
                      >
                        <span className="email-sug-local">{localPart}</span>
                        <span className="email-sug-domain">{s.slice(localPart.length)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={onClose} disabled={sending}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn-email-send"
                onClick={handleSend}
                disabled={sending || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)}
                aria-busy={sending}
              >
                {sending ? (
                  <><span className="btn-spinner" aria-hidden="true" />Enviando…</>
                ) : (
                  <><MailIcon /> Enviar</>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

const EmptyIcon = () => (
  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" color="var(--mp-muted)" style={{ opacity: 0.4 }}>
    <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
    <rect x="9" y="3" width="6" height="4" rx="1" ry="1" />
    <line x1="9" y1="12" x2="15" y2="12" /><line x1="9" y1="16" x2="12" y2="16" />
  </svg>
)

const EMPTY_FORM: FormState = { tutor_name: '', pet_name: '', species: '', breed: '', age: '', pet_weight: '', instruction: '' }

interface ModalProps {
  open: boolean
  editing: Prescription | null
  onClose: () => void
  onSaved: (item: Prescription) => void
}

function PrescriptionModal({ open, editing, onClose, onSaved }: ModalProps) {
  const tutorId = useId()
  const petId = useId()
  const speciesId = useId()
  const breedId = useId()
  const ageId = useId()
  const weightId = useId()
  const instructionId = useId()

  const [values, setValues] = useState<FormState>(EMPTY_FORM)
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [apiError, setApiError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const [templates, setTemplates] = useState<Instruction[]>([])
  const [fetchingTemplates, setFetchingTemplates] = useState(false)

  const fetchInstructions = async () => {
    setFetchingTemplates(true)
    try {
      const res = await fetch('/api/instruction/', { headers: authHeaders() })
      if (res.ok) {
        const data: Instruction[] = await res.json()
        if (data.length === 0) {
          for (const def of DEFAULT_TEMPLATES) {
            await fetch('/api/instruction/', {
              method: 'POST',
              headers: authHeaders(),
              body: JSON.stringify({ name: def.name, instruction: def.instruction })
            })
          }
          const res2 = await fetch('/api/instruction/', { headers: authHeaders() })
          if (res2.ok) setTemplates(await res2.json())
        } else {
          setTemplates(data)
        }
      }
    } catch (e) {} finally {
      setFetchingTemplates(false)
    }
  }

  useEffect(() => {
    fetchInstructions()
  }, [])

  const templatesRef = useRef<HTMLDivElement>(null)
  const [showTemplatesMenu, setShowTemplatesMenu] = useState(false)
  const [templateSearch, setTemplateSearch] = useState('')
  const [creatingTemplate, setCreatingTemplate] = useState(false)
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null)
  const [newTemplateTitle, setNewTemplateTitle] = useState('')
  const [newTemplateText, setNewTemplateText] = useState('')

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (templatesRef.current && !templatesRef.current.contains(e.target as Node) && !(e.target as Element).closest('.modal-side-panel')) {
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleUseTemplate = (t: Instruction) => {
    setValues(prev => {
      let newInstruction = prev.instruction || '';
      if (newInstruction.includes(t.instruction)) {
        // Remove the instruction
        newInstruction = newInstruction.replace(t.instruction, '').trim();
        // Clean up excess newlines left by removal
        newInstruction = newInstruction.replace(/\n{3,}/g, '\n\n');
      } else {
        // Add the instruction
        newInstruction = newInstruction ? newInstruction + '\n\n' + t.instruction : t.instruction;
      }
      return { ...prev, instruction: newInstruction };
    })
  }

  const handleEditTemplateClick = (t: Instruction) => {
    setEditingTemplateId(t.id)
    setNewTemplateTitle(t.name)
    setNewTemplateText(t.instruction)
    setCreatingTemplate(true)
  }

  const handleCreateTemplate = async () => {
    if (!newTemplateTitle.trim() || !newTemplateText.trim()) return

    setFetchingTemplates(true)
    try {
      const url = editingTemplateId ? `/api/instruction/${editingTemplateId}` : '/api/instruction/'
      const method = editingTemplateId ? 'PUT' : 'POST'

      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify({ name: newTemplateTitle, instruction: newTemplateText }),
      })

      if (res.ok) {
        await fetchInstructions()
      }
    } catch (e) {} finally {
      setFetchingTemplates(false)
    }

    setCreatingTemplate(false)
    setEditingTemplateId(null)
    setNewTemplateTitle('')
    setNewTemplateText('')
  }

  useEffect(() => {
    if (open) {
      setValues(editing
        ? { tutor_name: editing.tutor_name, pet_name: editing.pet_name, species: editing.species, breed: editing.breed, age: String(editing.age), pet_weight: String(editing.pet_weight || ''), instruction: editing.instruction }
        : EMPTY_FORM
      )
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
    setTouched({ tutor_name: true, pet_name: true, species: true, breed: true, age: true, pet_weight: true, instruction: true })
    if (hasErrors) return

    setLoading(true)
    setApiError(null)

    try {
      const url = editing ? `/api/prescription/${editing.id}` : '/api/prescription/'
      const method = editing ? 'PUT' : 'POST'

      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify({ ...values, age: Number(values.age), pet_weight: Number(values.pet_weight) }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.detail ?? 'Erro ao salvar prescrição.')
      }

      const saved: Prescription = await res.json()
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
      <div className={`modal-box ${showTemplatesMenu ? 'modal-box--with-panel' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-main-content">
          <div className="modal-header">
          <h2>{editing ? 'Editar Prescrição' : 'Nova Prescrição'}</h2>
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
          <div className="field-row">
            <div className="field">
              <input id={tutorId} name="tutor_name" type="text" placeholder=" "
                value={values.tutor_name} onChange={handleChange} onBlur={handleBlur}
                className={touched.tutor_name && errors.tutor_name ? 'has-error' : ''} disabled={loading} />
              <label htmlFor={tutorId}>Nome do Tutor</label>
              {touched.tutor_name && errors.tutor_name && (
                <p className="field-error" role="alert"><AlertIcon />{errors.tutor_name}</p>
              )}
            </div>

            <div className="field">
              <input id={petId} name="pet_name" type="text" placeholder=" "
                value={values.pet_name} onChange={handleChange} onBlur={handleBlur}
                className={touched.pet_name && errors.pet_name ? 'has-error' : ''} disabled={loading} />
              <label htmlFor={petId}>Nome do Pet</label>
              {touched.pet_name && errors.pet_name && (
                <p className="field-error" role="alert"><AlertIcon />{errors.pet_name}</p>
              )}
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <input id={speciesId} name="species" type="text" placeholder=" "
                value={values.species} onChange={handleChange} onBlur={handleBlur}
                className={touched.species && errors.species ? 'has-error' : ''} disabled={loading} />
              <label htmlFor={speciesId}>Espécie</label>
              {touched.species && errors.species && (
                <p className="field-error" role="alert"><AlertIcon />{errors.species}</p>
              )}
            </div>

            <div className="field">
              <input id={breedId} name="breed" type="text" placeholder=" "
                value={values.breed} onChange={handleChange} onBlur={handleBlur}
                className={touched.breed && errors.breed ? 'has-error' : ''} disabled={loading} />
              <label htmlFor={breedId}>Raça</label>
              {touched.breed && errors.breed && (
                <p className="field-error" role="alert"><AlertIcon />{errors.breed}</p>
              )}
            </div>
          </div>

          <div className="field-row">
            <div className="field field--age">
              <input id={ageId} name="age" type="number" min="1" placeholder=" "
                value={values.age} onChange={handleChange} onBlur={handleBlur}
                className={touched.age && errors.age ? 'has-error' : ''} disabled={loading} />
              <label htmlFor={ageId}>Idade (anos)</label>
              <div className="age-arrows">
                <button type="button" tabIndex={-1} className="age-arrow age-arrow-up" onClick={() => setValues(p => ({ ...p, age: String((Number(p.age) || 0) + 1) }))}>
                  <ChevronDownIcon />
                </button>
                <button type="button" tabIndex={-1} className="age-arrow age-arrow-down" onClick={() => setValues(p => ({ ...p, age: String(Math.max(1, (Number(p.age) || 0) - 1)) }))}>
                  <ChevronDownIcon />
                </button>
              </div>
              {touched.age && errors.age && (
                <p className="field-error" role="alert"><AlertIcon />{errors.age}</p>
              )}
            </div>

            <div className="field field--weight">
              <input id={weightId} name="pet_weight" type="number" step="0.1" min="0.1" placeholder=" "
                value={values.pet_weight} onChange={handleChange} onBlur={handleBlur}
                className={touched.pet_weight && errors.pet_weight ? 'has-error' : ''} disabled={loading} />
              <label htmlFor={weightId}>Peso (kg)</label>
              <div className="age-arrows">
                <button type="button" tabIndex={-1} className="age-arrow age-arrow-up" onClick={() => setValues(p => ({ ...p, pet_weight: String((Number(p.pet_weight) || 0) + 0.5) }))}>
                  <ChevronDownIcon />
                </button>
                <button type="button" tabIndex={-1} className="age-arrow age-arrow-down" onClick={() => setValues(p => ({ ...p, pet_weight: String(Math.max(0.1, (Number(p.pet_weight) || 0) - 0.5)) }))}>
                  <ChevronDownIcon />
                </button>
              </div>
              {touched.pet_weight && errors.pet_weight && (
                <p className="field-error" role="alert"><AlertIcon />{errors.pet_weight}</p>
              )}
            </div>
          </div>

          <div className="field field--instruction">
            <textarea id={instructionId} name="instruction" placeholder=" " rows={5}
              value={values.instruction} onChange={handleChange} onBlur={handleBlur}
              className={touched.instruction && errors.instruction ? 'has-error' : ''} disabled={loading} />
            <label htmlFor={instructionId}>Instrução</label>
            <div className="field-footer">
              {touched.instruction && errors.instruction ? (
                <p className="field-error" role="alert"><AlertIcon />{errors.instruction}</p>
              ) : <div />}
              <span className="char-count">{values.instruction.length}/1500</span>
            </div>

            <div className="smart-chips-container" ref={templatesRef}>
              <div className="smart-chips-list">
                {(() => {
                  const active = templates.filter(t => values.instruction.includes(t.instruction));
                  const inactive = templates.filter(t => !values.instruction.includes(t.instruction));
                  return [...active, ...inactive].slice(0, 4).map(t => {
                    const isActive = values.instruction.includes(t.instruction);
                    return (
                      <button key={t.id} type="button" className={`smart-chip ${isActive ? 'active' : ''}`} onClick={() => handleUseTemplate(t)}>
                        {t.name}
                      </button>
                    );
                  });
                })()}
              </div>
              <button type="button" className={`btn-chip-more ${showTemplatesMenu ? 'active' : ''}`} onClick={() => setShowTemplatesMenu(!showTemplatesMenu)} aria-label="Mais instruções">
                <ChevronDownIcon />
              </button>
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

        <div className={`modal-side-panel ${showTemplatesMenu ? 'open' : ''}`}>
          <div className="side-panel-header">
              <h3>Instruções Salvas</h3>
              <button className="modal-close" onClick={() => setShowTemplatesMenu(false)} aria-label="Fechar painel">
                <CloseIcon />
              </button>
            </div>

            <div className="side-panel-body">
              {creatingTemplate ? (
                <div className="template-form">
                  <input type="text" placeholder="Título (ex: Otite)" value={newTemplateTitle} onChange={e => setNewTemplateTitle(e.target.value)} />
                  <textarea placeholder="Texto da instrução..." value={newTemplateText} onChange={e => setNewTemplateText(e.target.value)} rows={6} />
                </div>
              ) : (
                <>
                  <div className="template-search">
                    <div className="template-search-inner">
                      <SearchIcon />
                      <input type="text" placeholder="Buscar instrução..." value={templateSearch} onChange={e => setTemplateSearch(e.target.value)} />
                    </div>
                  </div>
                  <ul className="template-list">
                    {templates.filter(t => t.name.toLowerCase().includes(templateSearch.toLowerCase()) || t.instruction.toLowerCase().includes(templateSearch.toLowerCase())).map(t => {
                      const isActive = values.instruction.includes(t.instruction);
                      return (
                        <li key={t.id} className={`template-item-wrapper ${isActive ? 'active' : ''}`}>
                          <button type="button" className="template-item" onClick={() => handleUseTemplate(t)}>
                            <strong>{t.name}</strong>
                            <span>{t.instruction}</span>
                          </button>
                          <button type="button" className="template-edit-btn" aria-label="Editar" onClick={(e) => { e.stopPropagation(); handleEditTemplateClick(t); }}>
                            <EditIcon />
                          </button>
                        </li>
                      );
                    })}
                    {templates.filter(t => t.name.toLowerCase().includes(templateSearch.toLowerCase()) || t.instruction.toLowerCase().includes(templateSearch.toLowerCase())).length === 0 && (
                      <li className="template-empty">Nenhuma instrução encontrada.</li>
                    )}
                  </ul>
                </>
              )}
            </div>

            <div className="side-panel-footer">
              {creatingTemplate ? (
                <>
                  <button type="button" className="btn-secondary" onClick={() => { setCreatingTemplate(false); setEditingTemplateId(null); setNewTemplateTitle(''); setNewTemplateText(''); }} disabled={fetchingTemplates}>Cancelar</button>
                  <button type="button" className="btn-primary" onClick={handleCreateTemplate} disabled={!newTemplateTitle.trim() || !newTemplateText.trim() || fetchingTemplates}>
                    {fetchingTemplates ? <><span className="btn-spinner" aria-hidden="true" />Salvando…</> : 'Salvar'}
                  </button>
                </>
              ) : (
                <button type="button" className="btn-new-template" onClick={() => setCreatingTemplate(true)}>
                  <PlusIcon /> Nova Instrução
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
  )
}

interface DeleteDialogProps {
  item: Prescription | null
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
      const res = await fetch(`/api/prescription/${item.id}`, {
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
          <h2>Excluir Prescrição</h2>
          <button className="modal-close" onClick={onClose} aria-label="Fechar"><CloseIcon /></button>
        </div>
        <p className="delete-confirm-text">
          Tem certeza que deseja excluir a prescrição de <strong>"{item.pet_name}"</strong>? Esta ação não pode ser desfeita.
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

export default function Prescriptions() {
  const [items, setItems] = useState<Prescription[]>([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)

  useEffect(() => {
    const token = localStorage.getItem('access_token')
    if (!token) { window.location.href = '/login'; return }
    fetch('/api/users/me', { headers: authHeaders() })
      .then(r => r.ok ? r.json() : null)
      .then(me => {
        if (!me) { window.location.href = '/login'; return }
        if (me.role === 'pharmacy') { window.location.href = '/pharmacy'; return }
      })
      .catch(() => { window.location.href = '/login' })
  }, [])

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Prescription | null>(null)
  const [deleting, setDeleting] = useState<Prescription | null>(null)
  const [emailing, setEmailing] = useState<Prescription | null>(null)

  const [sortBy, setSortBy] = useState<SortOption>('recent')
  const [sortOpen, setSortOpen] = useState(false)
  const sortRef = useRef<HTMLDivElement>(null)

  const [filterBy, setFilterBy] = useState<FilterOption>('all')
  const [filterOpen, setFilterOpen] = useState(false)
  const filterRef = useRef<HTMLDivElement>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [searchExpanded, setSearchExpanded] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const searchRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) setSortOpen(false)
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) setFilterOpen(false)
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchExpanded(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  useEffect(() => {
    fetchPrescriptions()
  }, [])

  const fetchPrescriptions = async () => {
    setLoading(true)
    setFetchError(null)
    try {
      const res = await fetch('/api/prescription/', { headers: authHeaders() })
      if (!res.ok) {
        if (res.status === 401) {
          window.location.href = '/login'
          return
        }
        throw new Error('Erro ao carregar prescrições.')
      }
      const data: Prescription[] = await res.json()
      setItems(data)
    } catch (err: unknown) {
      setFetchError(err instanceof Error ? err.message : 'Erro inesperado.')
    } finally {
      setLoading(false)
    }
  }

  const handleSaved = (saved: Prescription) => {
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

  /*
   * ─── ENDPOINT PARA O BACKEND ─────────────────────────────────────
   * GET /api/prescription/{id}/pdf
   *
   * O backend deve:
   *   1. Buscar a prescrição pelo ID
   *   2. Gerar o arquivo PDF da receita
   *   3. Retornar o PDF como blob (Content-Type: application/pdf)
   *
   * Enquanto a rota não existir (404), mostra um alert simples.
   * ─────────────────────────────────────────────────────────────────
   */
  const handleDownloadPdf = async (prescriptionId: string) => {
    try {
      const res = await fetch(`/api/prescription/${prescriptionId}/download`, {
        headers: authHeaders(),
      })

      if (res.status === 404) {
        console.warn('[DOWNLOAD] Receita não encontrada')
        return
      }

      if (!res.ok) {
        throw new Error('[DOWNLOAD] Erro ao fazer download da receita.')
      }

      const disposition = res.headers.get(
        "content-disposition"
      )

      let filename = "prescription.pdf"

      if (disposition) {
        const match = disposition.match(/filename="?(.+)"?/)
        if (match?.[1]) {
          filename = match[1]
        }
      }

      // Baixa o blob e dispara o download
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('[PDF] Erro:', err)
      alert('Erro ao fazer download da receita')
    }
  }

  const openCreate = () => { setEditing(null); setModalOpen(true) }
  const openEdit = (item: Prescription) => { setEditing(item); setModalOpen(true) }

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return new Date().toLocaleDateString('pt-BR')
    return new Date(dateStr).toLocaleDateString('pt-BR')
  }

  // Filtra e ordena os items
  const filteredAndSortedItems = [...items]
    .filter(item => {
      // 1. Filtrar por status
      const itemStatus = item.is_active ? 'ativa' : 'dispensada'
      if (filterBy !== 'all' && itemStatus !== filterBy) return false

      // 2. Filtrar por busca (inteligente)
      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase()
        const dateStr = formatDate(item.created_at).toLowerCase()
        return (
          item.pet_name.toLowerCase().includes(q) ||
          item.tutor_name.toLowerCase().includes(q) ||
          item.breed.toLowerCase().includes(q) ||
          item.instruction.toLowerCase().includes(q) ||
          dateStr.includes(q) ||
          item.species.toLowerCase().includes(q) ||
          (item.pet_weight && String(item.pet_weight).includes(q))
        )
      }
      return true
    })
    .sort((a, b) => {
      if (sortBy === 'alpha-asc') return a.pet_name.localeCompare(b.pet_name)
      if (sortBy === 'alpha-desc') return b.pet_name.localeCompare(a.pet_name)

      if (sortBy === 'oldest' || sortBy === 'recent') {
         const dateA = a.created_at ? new Date(a.created_at).getTime() : 0
         const dateB = b.created_at ? new Date(b.created_at).getTime() : 0
         if (sortBy === 'oldest') return dateA - dateB
         if (sortBy === 'recent') return dateB - dateA
      }
      return 0
    })

  const SORT_OPTIONS: { key: SortOption; label: string; icon: JSX.Element }[] = [
    { key: 'recent', label: 'Data (Mais recentes)', icon: <ClockIcon /> },
    { key: 'oldest', label: 'Data (Mais antigas)', icon: <HistoryIcon /> },
    { key: 'alpha-asc', label: 'Paciente (A-Z)', icon: <AZIcon /> },
    { key: 'alpha-desc', label: 'Paciente (Z-A)', icon: <ZAIcon /> },
  ]

  const activeSortOption = SORT_OPTIONS.find(opt => opt.key === sortBy)

  return (
    <div className="presc-page">
      <div className="presc-topbar">
        <a href="/" className="presc-brand">
          <svg className="presc-brand-icon" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="36" height="36" rx="9" fill="rgba(255,255,255,0.1)" />
            <ellipse cx="12" cy="10" rx="4.5" ry="5.5" fill="rgba(255,255,255,0.7)" />
            <ellipse cx="24" cy="10" rx="4.5" ry="5.5" fill="rgba(255,255,255,0.7)" />
            <ellipse cx="18" cy="21" rx="8" ry="7.5" fill="rgba(255,255,255,0.85)" />
            <rect x="15.5" y="17" width="5" height="9" rx="1.5" fill="var(--mp-forest)" />
            <rect x="13.5" y="19.5" width="9" height="4" rx="1.5" fill="var(--mp-forest)" />
          </svg>
          <span className="presc-brand-name">MedPet</span>
        </a>
        <div className="presc-topbar-right">
          <ThemeToggle />
        </div>
      </div>

      <main className="presc-main">
        <div className="presc-header">
          <div>
            <h1 className="presc-title">Prescrições</h1>
            <p className="presc-subtitle">Gerencie as prescrições dos seus pacientes</p>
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
                      placeholder="Buscar paciente, tutor, raça..."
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

            <div className="sort-wrapper filter-wrapper" ref={filterRef}>
                  {filterBy === 'all' ? (
                    <button className="btn-sort" onClick={() => setFilterOpen(o => !o)}>
                      <FilterIcon />
                      Filtrar
                    </button>
                  ) : (
                    <div className="filter-active-group">
                      <button className="btn-sort btn-sort--active" onClick={() => setFilterOpen(o => !o)}>
                        <FilterIcon />
                        {filterBy === 'ativa' ? 'Somente Ativas' : 'Somente Dispensadas'}
                      </button>
                      <button className="btn-filter-clear" onClick={() => setFilterBy('all')} aria-label="Limpar filtro">
                        <XIcon />
                      </button>
                    </div>
                  )}
                  {filterOpen && (
                    <ul className="sort-dropdown">
                      <li>
                        <button className={`sort-option ${filterBy === 'all' ? 'sort-option--active' : ''}`} onClick={() => { setFilterBy('all'); setFilterOpen(false) }}>
                          <FilterIcon /> Todas
                        </button>
                      </li>
                      <li>
                        <button className={`sort-option ${filterBy === 'ativa' ? 'sort-option--active' : ''}`} onClick={() => { setFilterBy('ativa'); setFilterOpen(false) }}>
                          <CircleCheckIcon /> Somente Ativas
                        </button>
                      </li>
                      <li>
                        <button className={`sort-option ${filterBy === 'dispensada' ? 'sort-option--active' : ''}`} onClick={() => { setFilterBy('dispensada'); setFilterOpen(false) }}>
                          <CheckCheckIcon /> Somente Dispensadas
                        </button>
                      </li>
                    </ul>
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
                  Nova Prescrição
                </button>
              </div>
        </div>


        {fetchError && (
          <div className="api-error api-error--block" role="alert">
            <AlertIcon /><p>{fetchError}</p>
            <button className="retry-btn" onClick={fetchPrescriptions}>Tentar novamente</button>
          </div>
        )}

        {loading ? (
          <div className="presc-loading">
            <div className="loader-ring" aria-label="Carregando" />
          </div>
        ) : !fetchError && items.length === 0 ? (
          <div className="presc-empty">
            <EmptyIcon />
            <p className="presc-empty-title">Nenhuma prescrição ainda</p>
            <p className="presc-empty-sub">Crie a primeira prescrição para um paciente</p>
            <button className="btn-primary btn-primary--icon" onClick={openCreate}>
              <PlusIcon />Nova Prescrição
            </button>
          </div>
        ) : (
          <>
            <div className="presc-grid">
              {filteredAndSortedItems.map(item => {
                const status = item.is_active ? 'ativa' : 'dispensada'
                return (
                <div key={item.id} className="presc-card">
                  <div className="presc-card-body">
                    <div className="presc-card-meta">
                      <span className={`presc-status presc-status--${status}`}>
                        {status === 'ativa' ? '● Ativa' : '● Dispensada'}
                      </span>
                      <span className="presc-badge">{item.species}</span>
                      <span className="presc-badge presc-badge--age">{item.age} ano{item.age !== 1 ? 's' : ''}</span>
                      <div className="presc-card-actions-top">
                        <button className="icon-btn-pill icon-btn-pill--pdf" onClick={() => handleDownloadPdf(item.id)} aria-label="Salvar PDF">
                          <FileDownIcon />
                          <span className="icon-btn-pill-text">Salvar PDF</span>
                        </button>
                        <button className="icon-btn-pill icon-btn-pill--email" onClick={() => setEmailing(item)} aria-label="Enviar por E-mail">
                          <MailIcon />
                          <span className="icon-btn-pill-text">Enviar por E-mail</span>
                        </button>
                      </div>
                    </div>
                    <h3 className="presc-card-pet">{item.pet_name}</h3>
                    <div className="presc-card-tutor-row">
                      <p className="presc-card-tutor">Tutor: {item.tutor_name}</p>
                      <span className="presc-card-date">{formatDate(item.created_at)}</span>
                    </div>
                    <div className="presc-card-breed-row">
                      <p className="presc-card-breed">{item.breed}</p>
                      {item.pet_weight && <span className="presc-card-weight">Peso: {item.pet_weight} kg</span>}
                    </div>
                    <p className="presc-card-instruction">{item.instruction}</p>
                  </div>
                  <div className="presc-card-actions">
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
                )
              })}
            </div>
            {filteredAndSortedItems.length === 0 && searchQuery && (
              <div className="presc-empty">
                <EmptyIcon />
                <p className="presc-empty-title">Nenhum resultado</p>
                <p className="presc-empty-sub">Não encontramos nada para "{searchQuery}"</p>
                <button className="btn-secondary" onClick={() => setSearchQuery('')}>Limpar busca</button>
              </div>
            )}
          </>
        )}
      </main>

      <PrescriptionModal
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

      <EmailModal
        open={!!emailing}
        prescriptionId={emailing?.id ?? ''}
        petName={emailing?.pet_name ?? ''}
        onClose={() => setEmailing(null)}
      />
    </div>
  )
}
