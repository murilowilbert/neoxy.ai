import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import ThemeToggle from './components/ThemeToggle'
import './PharmacyHome.css'

function authHeaders() {
  const token = localStorage.getItem('access_token')
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
}

const QrIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="5" height="5" rx="1"/><rect x="16" y="3" width="5" height="5" rx="1"/><rect x="3" y="16" width="5" height="5" rx="1"/>
    <path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/>
  </svg>
)

const SearchIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
  </svg>
)

const LogoutIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
  </svg>
)

export default function PharmacyHome() {
  const navigate = useNavigate()
  const [userName, setUserName] = useState('')
  const [prescriptionId, setPrescriptionId] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const token = localStorage.getItem('access_token')
    if (!token) { navigate('/login'); return }

    fetch('/api/users/me', { headers: authHeaders() })
      .then(r => r.ok ? r.json() : null)
      .then(me => {
        if (!me) { navigate('/login'); return }
        if (me.role !== 'pharmacy') { navigate('/prescriptions'); return }
        setUserName(me.full_name)
      })
      .catch(() => navigate('/login'))
  }, [])

  const handleGo = () => {
    const trimmed = prescriptionId.trim()
    if (!trimmed) { setError('Informe o ID da prescrição.'); return }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    const id = uuidRegex.test(trimmed) ? trimmed : trimmed.split('/').pop() ?? trimmed

    setError('')
    navigate(`/validator/${id}`)
  }

  const handleLogout = () => {
    localStorage.removeItem('access_token')
    navigate('/login')
  }

  return (
    <div className="ph-page">
      <div className="ph-topbar">
        <a href="/" className="ph-brand">
          <svg className="ph-brand-icon" viewBox="0 0 36 36" fill="none">
            <rect width="36" height="36" rx="9" fill="rgba(255,255,255,0.1)"/>
            <ellipse cx="12" cy="10" rx="4.5" ry="5.5" fill="rgba(255,255,255,0.7)"/>
            <ellipse cx="24" cy="10" rx="4.5" ry="5.5" fill="rgba(255,255,255,0.7)"/>
            <ellipse cx="18" cy="21" rx="8" ry="7.5" fill="rgba(255,255,255,0.85)"/>
            <rect x="15.5" y="17" width="5" height="9" rx="1.5" fill="var(--mp-forest)"/>
            <rect x="13.5" y="19.5" width="9" height="4" rx="1.5" fill="var(--mp-forest)"/>
          </svg>
          <span className="ph-brand-name">MedPet</span>
        </a>
        <div className="ph-topbar-right">
          <ThemeToggle />
          <button className="ph-logout" onClick={handleLogout} aria-label="Sair">
            <LogoutIcon /> Sair
          </button>
        </div>
      </div>

      <main className="ph-main">
        <div className="ph-card">
          <div className="ph-card-icon">
            <QrIcon />
          </div>

          <h1 className="ph-title">Olá{userName ? `, ${userName.split(' ')[0]}` : ''}!</h1>
          <p className="ph-sub">
            Escaneie o QR code de uma prescrição ou informe o ID abaixo para validar e dispensar.
          </p>

          <div className="ph-input-group">
            <div className={`ph-input-wrapper ${error ? 'has-error' : ''}`}>
              <SearchIcon />
              <input
                type="text"
                placeholder="Cole aqui o ID ou URL da prescrição"
                value={prescriptionId}
                onChange={e => { setPrescriptionId(e.target.value); setError('') }}
                onKeyDown={e => e.key === 'Enter' && handleGo()}
              />
            </div>
            {error && <p className="ph-input-error">{error}</p>}
            <button className="ph-btn-go" onClick={handleGo}>
              Validar Prescrição
            </button>
          </div>

          <p className="ph-hint">
            O QR code da receita leva diretamente para a página de validação.
          </p>
        </div>
      </main>
    </div>
  )
}
