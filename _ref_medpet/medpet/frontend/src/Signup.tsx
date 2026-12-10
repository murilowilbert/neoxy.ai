import { useState, useId, useRef } from 'react'
import { Stethoscope } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import ThemeToggle from './components/ThemeToggle'
import './Login.css'
import './Signup.css'

const EMAIL_DOMAINS = ['@gmail.com', '@hotmail.com', '@outlook.com', '@yahoo.com', '@icloud.com']

type UserType = 'medicina' | 'farmacia'

interface FormState {
  full_name: string
  email: string
  password: string
  confirmPassword: string
  registration_number: string
  specialty: string
  company_name: string
  cnpj: string
  phone: string
}

interface FormErrors {
  full_name?: string
  email?: string
  password?: string
  confirmPassword?: string
  registration_number?: string
  company_name?: string
}

function validate(values: FormState, userType: UserType): FormErrors {
  const errors: FormErrors = {}
  if (!values.full_name.trim() || values.full_name.trim().length < 2)
    errors.full_name = 'Nome completo é obrigatório'
  if (!values.email.trim())
    errors.email = 'E-mail é obrigatório'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email))
    errors.email = 'Informe um e-mail válido'
  if (!values.password)
    errors.password = 'Senha é obrigatória'
  else if (values.password.length < 8)
    errors.password = 'Mínimo de 8 caracteres'
  if (!values.confirmPassword)
    errors.confirmPassword = 'Confirme sua senha'
  else if (values.confirmPassword !== values.password)
    errors.confirmPassword = 'As senhas não coincidem'
  if (!values.registration_number.trim())
    errors.registration_number = userType === 'medicina' ? 'CRMV é obrigatório' : 'CRF é obrigatório'
  if (userType === 'farmacia' && !values.company_name.trim())
    errors.company_name = 'Nome da farmácia é obrigatório'
  return errors
}

const EyeIcon = ({ open }: { open: boolean }) =>
  open ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  )

const AlertIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" color="var(--mp-error)">
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="8" x2="12" y2="12" />
    <line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
)

const MedicinaIcon = () => <Stethoscope width="32" height="32" strokeWidth={1.5} />

const FarmaciaIcon = () => (
  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <path d="M12 8v8M8 12h8" />
  </svg>
)

const CheckIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
)

export default function Signup() {
  const navigate = useNavigate()

  const nameId = useId()
  const emailId = useId()
  const regId = useId()
  const specialtyId = useId()
  const companyId = useId()
  const cnpjId = useId()
  const phoneId = useId()
  const passwordId = useId()
  const confirmPasswordId = useId()

  const formRef = useRef<HTMLDivElement>(null)

  const [userType, setUserType] = useState<UserType>('medicina')
  const [values, setValues] = useState<FormState>({
    full_name: '',
    email: '',
    password: '',
    confirmPassword: '',
    registration_number: '',
    specialty: '',
    company_name: '',
    cnpj: '',
    phone: '',
  })
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [showPass, setShowPass] = useState(false)
  const [showConfirmPass, setShowConfirmPass] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const [apiErrorField, setApiErrorField] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [showEmailSuggestions, setShowEmailSuggestions] = useState(false)


  const atIndex = values.email.indexOf('@')
  const hasAt = atIndex >= 0
  const localPart = hasAt ? values.email.slice(0, atIndex) : values.email
  const typedDomain = hasAt ? values.email.slice(atIndex) : ''
  const emailSuggestions = localPart.length > 0
    ? EMAIL_DOMAINS.filter(d => !hasAt || d.startsWith(typedDomain)).map(d => localPart + d)
    : []

  const errors = validate(values, userType)
  const hasErrors = Object.keys(errors).length > 0

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues(prev => ({ ...prev, [e.target.name]: e.target.value }))
    setApiError(null)
  }

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setTouched(prev => ({ ...prev, [e.target.name]: true }))
  }

  const handleTypeChange = (type: UserType) => {
    setUserType(type)
    setTouched({})
    setApiError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const requiredFields = ['full_name', 'email', 'password', 'confirmPassword', 'registration_number']
    if (userType === 'farmacia') requiredFields.push('company_name')
    setTouched(Object.fromEntries(requiredFields.map(f => [f, true])))
    setApiErrorField(null)

    if (hasErrors) {

      setTimeout(() => {
        const firstError = formRef.current?.querySelector('.has-error') as HTMLElement | null
        if (firstError) {
          firstError.scrollIntoView({ behavior: 'smooth', block: 'center' })
          firstError.focus()
        }
      }, 50)
      return
    }

    setLoading(true)
    setApiError(null)

    try {
      const payload: Record<string, unknown> = {
        email: values.email,
        password: values.password,
        full_name: values.full_name,
        role: userType === 'medicina' ? 'veterinarian' : 'pharmacy',
        crmv: userType === 'medicina' ? (values.registration_number || null) : null,
        crf: userType === 'farmacia' ? (values.registration_number || null) : null,
      }

      const res = await fetch('/api/users/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        const detail = data?.detail
        let message = Array.isArray(detail)
          ? detail.map((e: { msg?: string }) => e.msg ?? String(e)).join(', ')
          : (typeof detail === 'string' ? detail : 'Erro ao criar conta. Tente novamente.')

        let errorField: string | null = null


        if (message === 'The user with this email already exists in the system' || message.includes('email already exists') || message.includes('este e-mail cadastrado')) {
          message = 'Este e-mail já está cadastrado.'
          errorField = 'email'
        } else if (message.includes('CRF') && (message.includes('already exists') || message.includes('já está cadastrado'))) {
          message = 'Este CRF já está cadastrado por outra farmácia.'
          errorField = 'registration_number'
        } else if (message.includes('CRMV') && (message.includes('already exists') || message.includes('já está cadastrado'))) {
          message = 'Este CRMV já está cadastrado por outro veterinário.'
          errorField = 'registration_number'
        }

        setApiErrorField(errorField)
        throw new Error(message)
      }

      setSuccess(true)
      setTimeout(() => navigate('/login'), 2500)
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Erro inesperado ao criar a conta.'
      setApiError(errorMsg)

      setTimeout(() => {
        formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 50)
    } finally {
      setLoading(false)
    }
  }

  if (success) {
    return (
      <div className="login-page relative">
        <div className="absolute top-4 right-4 z-50">
          <ThemeToggle />
        </div>
        <main className="login-form-side">
          <div className="login-card signup-success">
            <div className="success-icon">
              <CheckIcon />
            </div>
            <h2>Conta criada!</h2>
            <p>Seu cadastro foi realizado com sucesso. Redirecionando para o login…</p>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="login-page relative">
      <div className="absolute top-4 right-4 z-50">
        <ThemeToggle />
      </div>
      <main className="login-form-side">
        <div className="login-card signup-card" ref={formRef}>
          <div className="panel-brand">
            <div className="panel-brand-logo">
              <svg className="panel-brand-icon" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect width="36" height="36" rx="9" fill="rgba(255,255,255,0.1)" />
                <ellipse cx="12" cy="10" rx="4.5" ry="5.5" fill="rgba(255,255,255,0.7)" />
                <ellipse cx="24" cy="10" rx="4.5" ry="5.5" fill="rgba(255,255,255,0.7)" />
                <ellipse cx="18" cy="21" rx="8" ry="7.5" fill="rgba(255,255,255,0.85)" />
                <rect x="15.5" y="17" width="5" height="9" rx="1.5" fill="var(--mp-forest)" />
                <rect x="13.5" y="19.5" width="9" height="4" rx="1.5" fill="var(--mp-forest)" />
              </svg>
              <span className="panel-brand-name">MedPet</span>
            </div>
            <p className="panel-tagline">Saúde animal com cuidado</p>
          </div>

          <div className="login-card-head">
            <h1>Criar conta</h1>
            <p>Selecione seu perfil e preencha seus dados.</p>
          </div>

          <div className="type-selector">
            <button
              type="button"
              className={`type-card ${userType === 'medicina' ? 'active' : ''}`}
              onClick={() => handleTypeChange('medicina')}
            >
              <span className="type-card-icon"><MedicinaIcon /></span>
              <span className="type-card-title">Medicina</span>
              <span className="type-card-desc">Veterinário</span>
            </button>
            <button
              type="button"
              className={`type-card ${userType === 'farmacia' ? 'active' : ''}`}
              onClick={() => handleTypeChange('farmacia')}
            >
              <span className="type-card-icon"><FarmaciaIcon /></span>
              <span className="type-card-title">Farmácia</span>
              <span className="type-card-desc">Farmacêutico</span>
            </button>
          </div>

          {apiError && (
            <div className="api-error" role="alert">
              <AlertIcon />
              <p>{apiError}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="signup-section-label">Dados pessoais</div>

            <div className="field">
              <input
                id={nameId}
                type="text"
                name="full_name"
                placeholder=" "
                autoComplete="name"
                value={values.full_name}
                onChange={handleChange}
                onBlur={handleBlur}
                className={touched.full_name && errors.full_name ? 'has-error' : ''}
                aria-invalid={!!(touched.full_name && errors.full_name)}
                disabled={loading}
              />
              <label htmlFor={nameId}>Nome completo</label>
              {touched.full_name && errors.full_name && (
                <p className="field-error" role="alert"><AlertIcon />{errors.full_name}</p>
              )}
            </div>

            <div className="field email-field-wrapper">
              <input
                id={emailId}
                type="email"
                name="email"
                placeholder=" "
                autoComplete="off"
                value={values.email}
                onChange={(e) => { handleChange(e); setShowEmailSuggestions(true) }}
                onFocus={() => setShowEmailSuggestions(true)}
                onBlur={(e) => { handleBlur(e); setTimeout(() => setShowEmailSuggestions(false), 150) }}
                className={((touched.email && errors.email) || apiErrorField === 'email') ? 'has-error' : ''}
                aria-invalid={!!((touched.email && errors.email) || apiErrorField === 'email')}
                disabled={loading}
              />
              <label htmlFor={emailId}>E-mail</label>
              {showEmailSuggestions && emailSuggestions.length > 0 && (
                <ul className="email-suggestions">
                  {emailSuggestions.map(s => (
                    <li key={s}>
                      <button
                        type="button"
                        onMouseDown={e => { e.preventDefault(); setValues(prev => ({ ...prev, email: s })); setShowEmailSuggestions(false) }}
                      >
                        <span className="email-sug-local">{localPart}</span>
                        <span className="email-sug-domain">{s.slice(localPart.length)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {touched.email && errors.email && (
                <p className="field-error" role="alert"><AlertIcon />{errors.email}</p>
              )}
            </div>

            <div className="signup-section-label">
              {userType === 'medicina' ? 'Dados profissionais' : 'Dados da farmácia'}
            </div>

            {userType === 'farmacia' && (
              <div className="field">
                <input
                  id={companyId}
                  type="text"
                  name="company_name"
                  placeholder=" "
                  value={values.company_name}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={touched.company_name && errors.company_name ? 'has-error' : ''}
                  aria-invalid={!!(touched.company_name && errors.company_name)}
                  disabled={loading}
                />
                <label htmlFor={companyId}>Nome da farmácia</label>
                {touched.company_name && errors.company_name && (
                  <p className="field-error" role="alert"><AlertIcon />{errors.company_name}</p>
                )}
              </div>
            )}

            <div className="field-row">
              <div className="field">
                <input
                  id={regId}
                  type="text"
                  name="registration_number"
                  placeholder=" "
                  value={values.registration_number}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={((touched.registration_number && errors.registration_number) || apiErrorField === 'registration_number') ? 'has-error' : ''}
                  aria-invalid={!!((touched.registration_number && errors.registration_number) || apiErrorField === 'registration_number')}
                  disabled={loading}
                />
                <label htmlFor={regId}>{userType === 'medicina' ? 'CRMV' : 'CRF'}</label>
                {touched.registration_number && errors.registration_number && (
                  <p className="field-error" role="alert"><AlertIcon />{errors.registration_number}</p>
                )}
              </div>

              <div className="field">
                <input
                  id={phoneId}
                  type="tel"
                  name="phone"
                  placeholder=" "
                  autoComplete="tel"
                  value={values.phone}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  disabled={loading}
                />
                <label htmlFor={phoneId}>Telefone (opcional)</label>
              </div>
            </div>

            {userType === 'medicina' && (
              <div className="field">
                <input
                  id={specialtyId}
                  type="text"
                  name="specialty"
                  placeholder=" "
                  value={values.specialty}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  disabled={loading}
                />
                <label htmlFor={specialtyId}>Especialidade (opcional)</label>
              </div>
            )}

            {userType === 'farmacia' && (
              <div className="field">
                <input
                  id={cnpjId}
                  type="text"
                  name="cnpj"
                  placeholder=" "
                  value={values.cnpj}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  disabled={loading}
                />
                <label htmlFor={cnpjId}>CNPJ (opcional)</label>
              </div>
            )}

            <div className="signup-section-label">Segurança</div>

            <div className="field">
              <input
                id={passwordId}
                type={showPass ? 'text' : 'password'}
                name="password"
                placeholder=" "
                autoComplete="new-password"
                value={values.password}
                onChange={handleChange}
                onBlur={handleBlur}
                className={touched.password && errors.password ? 'has-error' : ''}
                aria-invalid={!!(touched.password && errors.password)}
                disabled={loading}
                style={{ paddingRight: '44px' }}
              />
              <label htmlFor={passwordId}>Senha</label>
              <button type="button" className="field-suffix" onClick={() => setShowPass(p => !p)} tabIndex={-1} aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}>
                <EyeIcon open={showPass} />
              </button>
              {touched.password && errors.password && (
                <p className="field-error" role="alert"><AlertIcon />{errors.password}</p>
              )}
            </div>

            <div className="field">
              <input
                id={confirmPasswordId}
                type={showConfirmPass ? 'text' : 'password'}
                name="confirmPassword"
                placeholder=" "
                autoComplete="new-password"
                value={values.confirmPassword}
                onChange={handleChange}
                onBlur={handleBlur}
                className={touched.confirmPassword && errors.confirmPassword ? 'has-error' : ''}
                aria-invalid={!!(touched.confirmPassword && errors.confirmPassword)}
                disabled={loading}
                style={{ paddingRight: '44px' }}
              />
              <label htmlFor={confirmPasswordId}>Confirmar senha</label>
              <button type="button" className="field-suffix" onClick={() => setShowConfirmPass(p => !p)} tabIndex={-1} aria-label={showConfirmPass ? 'Ocultar senha' : 'Mostrar senha'}>
                <EyeIcon open={showConfirmPass} />
              </button>
              {touched.confirmPassword && errors.confirmPassword && (
                <p className="field-error" role="alert"><AlertIcon />{errors.confirmPassword}</p>
              )}
            </div>

            <button type="submit" className="login-btn" disabled={loading} aria-busy={loading}>
              {loading ? (
                <><span className="btn-spinner" aria-hidden="true" />Criando conta…</>
              ) : (
                'Criar conta'
              )}
            </button>
          </form>

          <p className="login-footer">
            Já tem uma conta?
            <a href="/login">Entrar</a>
          </p>
        </div>
      </main>
    </div>
  )
}
