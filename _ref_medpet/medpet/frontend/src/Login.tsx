import { useState, useId } from 'react'
import ThemeToggle from './components/ThemeToggle'
import './Login.css'

interface FormState {
  email: string
  password: string
}

interface FormErrors {
  email?: string
  password?: string
}

function validate(values: FormState): FormErrors {
  const errors: FormErrors = {}
  if (!values.email.trim()) {
    errors.email = 'E-mail é obrigatório'
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
    errors.email = 'Informe um e-mail válido'
  }
  if (!values.password) {
    errors.password = 'Senha é obrigatória'
  } else if (values.password.length < 6) {
    errors.password = 'Mínimo de 6 caracteres'
  }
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
export default function Login() {
  const emailId = useId()
  const passwordId = useId()

  const [values, setValues] = useState<FormState>({ email: '', password: '' })
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [showPass, setShowPass] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const errors = validate(values)
  const hasErrors = Object.keys(errors).length > 0

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues(prev => ({ ...prev, [e.target.name]: e.target.value }))
    setApiError(null)
  }

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setTouched(prev => ({ ...prev, [e.target.name]: true }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    setTouched({ email: true, password: true })
    if (hasErrors) return

    setLoading(true)
    setApiError(null)

    try {
      const body = new URLSearchParams()
      body.append('username', values.email)
      body.append('password', values.password)

      const res = await fetch('/api/login/access-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.detail ?? 'Erro ao autenticar. Tente novamente.')
      }

      const data = await res.json()
      localStorage.setItem('access_token', data.access_token)

      const params = new URLSearchParams(window.location.search)
      const redirect = params.get('redirect')
      if (redirect) {
        window.location.href = redirect
        return
      }

      const meRes = await fetch('/api/users/me', {
        headers: { Authorization: `Bearer ${data.access_token}` },
      })
      const me = meRes.ok ? await meRes.json() : null
      window.location.href = me?.role === 'pharmacy' ? '/pharmacy' : '/prescriptions'
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : 'Erro inesperado.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page relative">
      <div className="absolute top-4 right-4 z-50">
        <ThemeToggle />
      </div>
      <main className="login-form-side">
        <div className="login-card">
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
            <h1>Bem-vindo</h1>
            <p>Entre com suas credenciais para acessar a plataforma.</p>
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
                id={emailId}
                type="email"
                name="email"
                placeholder=" "
                autoComplete="email"
                value={values.email}
                onChange={handleChange}
                onBlur={handleBlur}
                className={touched.email && errors.email ? 'has-error' : ''}
                aria-invalid={!!(touched.email && errors.email)}
                aria-describedby={touched.email && errors.email ? `${emailId}-err` : undefined}
                disabled={loading}
              />
              <label htmlFor={emailId}>E-mail</label>
              {touched.email && errors.email && (
                <p className="field-error" id={`${emailId}-err`} role="alert">
                  <AlertIcon />
                  {errors.email}
                </p>
              )}
            </div>

            <div className="field">
              <input
                id={passwordId}
                type={showPass ? 'text' : 'password'}
                name="password"
                placeholder=" "
                autoComplete="current-password"
                value={values.password}
                onChange={handleChange}
                onBlur={handleBlur}
                className={touched.password && errors.password ? 'has-error' : ''}
                aria-invalid={!!(touched.password && errors.password)}
                aria-describedby={touched.password && errors.password ? `${passwordId}-err` : undefined}
                disabled={loading}
                style={{ paddingRight: '44px' }}
              />
              <label htmlFor={passwordId}>Senha</label>
              <button
                type="button"
                className="field-suffix"
                onClick={() => setShowPass(p => !p)}
                aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}
                tabIndex={-1}
              >
                <EyeIcon open={showPass} />
              </button>
              {touched.password && errors.password && (
                <p className="field-error" id={`${passwordId}-err`} role="alert">
                  <AlertIcon />
                  {errors.password}
                </p>
              )}
            </div>

            <button
              type="submit"
              className="login-btn"
              disabled={loading}
              aria-busy={loading}
            >
              {loading ? (
                <>
                  <span className="btn-spinner" aria-hidden="true" />
                  Entrando…
                </>
              ) : (
                'Entrar'
              )}
            </button>
          </form>

          <p className="login-footer">
            Não tem uma conta?
            <a href="/signup">Cadastre-se</a>
          </p>
        </div>
      </main>
    </div>
  )
}
