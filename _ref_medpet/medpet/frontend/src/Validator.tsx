import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import ThemeToggle from './components/ThemeToggle'
import './Validator.css'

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
}

function authHeaders() {
  const token = localStorage.getItem('access_token')
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
}

const PawIcon = () => (
  <svg width="20" height="20" viewBox="0 0 36 36" fill="none">
    <ellipse cx="12" cy="10" rx="4.5" ry="5.5" fill="currentColor" opacity="0.7" />
    <ellipse cx="24" cy="10" rx="4.5" ry="5.5" fill="currentColor" opacity="0.7" />
    <ellipse cx="18" cy="21" rx="8" ry="7.5" fill="currentColor" opacity="0.85" />
  </svg>
)

const CheckIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 6 9 17l-5-5" />
  </svg>
)

const AlertIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
)

export default function Validator() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [prescription, setPrescription] = useState<Prescription | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dispensing, setDispensing] = useState(false)
  const [dispensed, setDispensed] = useState(false)

  useEffect(() => {
    const token = localStorage.getItem('access_token')
    if (!token) {
      navigate(`/login?redirect=/validator/${id}`)
      return
    }
    fetchPrescription()
  }, [id])

  const fetchPrescription = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/prescription/${id}/details`, { headers: authHeaders() })
      if (res.status === 401) {
        navigate(`/login?redirect=/validator/${id}`)
        return
      }
      if (res.status === 404) {
        setError('Prescrição não encontrada.')
        return
      }
      if (!res.ok) {
        setError('Erro ao carregar prescrição.')
        return
      }
      const data: Prescription = await res.json()
      setPrescription(data)
      if (!data.is_active) setDispensed(true)
    } catch {
      setError('Erro ao carregar prescrição.')
    } finally {
      setLoading(false)
    }
  }

  const handleDispense = async () => {
    if (!prescription) return
    setDispensing(true)
    try {
      const res = await fetch(`/api/prescription/${prescription.id}/validate`, {
        method: 'PUT',
        headers: authHeaders(),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data?.detail ?? 'Erro ao dispensar prescrição.')
        return
      }
      setDispensed(true)
      setPrescription(prev => prev ? { ...prev, is_active: false } : prev)
    } catch {
      setError('Erro ao dispensar prescrição.')
    } finally {
      setDispensing(false)
    }
  }

  return (
    <div className="val-page">
      <div className="val-topbar">
        <a href="/" className="val-brand">
          <svg className="val-brand-icon" viewBox="0 0 36 36" fill="none">
            <rect width="36" height="36" rx="9" fill="rgba(255,255,255,0.1)" />
            <ellipse cx="12" cy="10" rx="4.5" ry="5.5" fill="rgba(255,255,255,0.7)" />
            <ellipse cx="24" cy="10" rx="4.5" ry="5.5" fill="rgba(255,255,255,0.7)" />
            <ellipse cx="18" cy="21" rx="8" ry="7.5" fill="rgba(255,255,255,0.85)" />
            <rect x="15.5" y="17" width="5" height="9" rx="1.5" fill="var(--mp-forest)" />
            <rect x="13.5" y="19.5" width="9" height="4" rx="1.5" fill="var(--mp-forest)" />
          </svg>
          <span className="val-brand-name">MedPet</span>
        </a>
        <ThemeToggle />
      </div>

      <main className="val-main">
        {loading ? (
          <div className="val-loading">
            <div className="loader-ring" aria-label="Carregando" />
          </div>
        ) : error ? (
          <div className="val-error-card">
            <AlertIcon />
            <p>{error}</p>
          </div>
        ) : prescription ? (
          <div className="val-card">
            <div className="val-card-header">
              <PawIcon />
              <div>
                <h1 className="val-card-title">{prescription.pet_name}</h1>
                <p className="val-card-sub">Tutor: {prescription.tutor_name}</p>
              </div>
              <span className={`val-status ${dispensed ? 'val-status--dispensed' : 'val-status--active'}`}>
                {dispensed ? '● Dispensada' : '● Ativa'}
              </span>
            </div>

            <div className="val-grid">
              <div className="val-field">
                <span className="val-label">Espécie</span>
                <span className="val-value">{prescription.species}</span>
              </div>
              <div className="val-field">
                <span className="val-label">Raça</span>
                <span className="val-value">{prescription.breed}</span>
              </div>
              <div className="val-field">
                <span className="val-label">Idade</span>
                <span className="val-value">{prescription.age} ano{prescription.age !== 1 ? 's' : ''}</span>
              </div>
              {prescription.pet_weight && (
                <div className="val-field">
                  <span className="val-label">Peso</span>
                  <span className="val-value">{prescription.pet_weight} kg</span>
                </div>
              )}
            </div>

            <div className="val-instruction-box">
              <p className="val-label">Instrução</p>
              <p className="val-instruction-text">{prescription.instruction}</p>
            </div>

            {dispensed ? (
              <div className="val-dispensed-banner">
                <CheckIcon />
                <span>Esta prescrição já foi dispensada.</span>
              </div>
            ) : (
              <button
                className="val-btn-dispense"
                onClick={handleDispense}
                disabled={dispensing}
                aria-busy={dispensing}
              >
                {dispensing ? (
                  <><span className="btn-spinner" aria-hidden="true" />Dispensando…</>
                ) : (
                  <><CheckIcon />Dispensar Prescrição</>
                )}
              </button>
            )}
          </div>
        ) : null}
      </main>
    </div>
  )
}
