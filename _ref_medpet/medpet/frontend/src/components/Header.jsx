import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ThemeToggle from './ThemeToggle';

const BrandIcon = ({ className }) => (
  <svg className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="36" height="36" rx="9" fill="currentColor" />
    <ellipse cx="12" cy="10" rx="4.5" ry="5.5" fill="rgba(255,255,255,0.9)" />
    <ellipse cx="24" cy="10" rx="4.5" ry="5.5" fill="rgba(255,255,255,0.9)" />
    <ellipse cx="18" cy="21" rx="8" ry="7.5" fill="#ffffff" />
    <rect x="15.5" y="17" width="5" height="9" rx="1.5" fill="currentColor" />
    <rect x="13.5" y="19.5" width="9" height="4" rx="1.5" fill="currentColor" />
  </svg>
);

const ChevronIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const Header = () => {
  const navigate = useNavigate();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const check = () => setIsLoggedIn(!!localStorage.getItem('access_token'));
    check();
    window.addEventListener('storage', check);
    return () => window.removeEventListener('storage', check);
  }, []);

  useEffect(() => {
    const handleClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    setIsLoggedIn(false);
    setMenuOpen(false);
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/90 backdrop-blur-md">
      <div className="container mx-auto px-4 h-16 flex items-center justify-between">
        {/* Logo */}
        <div className="flex items-center gap-2 text-primary">
          <BrandIcon className="w-8 h-8" />
          <span className="text-2xl font-bold text-foreground font-serif tracking-tight">MedPet</span>
        </div>

        {/* Navigation */}
        <nav className="hidden md:flex items-center gap-8">
          <a href="#como-funciona" className="text-sm font-medium text-muted-foreground hover:text-primary transition-colors">
            Como Funciona
          </a>
          <a href="#beneficios" className="text-sm font-medium text-muted-foreground hover:text-primary transition-colors">
            Benefícios
          </a>
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-2 md:gap-4">
          <ThemeToggle />

          {isLoggedIn ? (
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen(o => !o)}
                className="btn-primary-landing gap-2 px-4 py-2 text-sm font-medium shadow-sm"
              >
                Meu Painel
                <ChevronIcon />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-48 bg-background border border-border rounded-lg shadow-lg py-1 z-50">
                  <Link
                    to="/instructions"
                    onClick={() => setMenuOpen(false)}
                    className="block px-4 py-2 text-sm text-foreground hover:bg-muted transition-colors"
                  >
                    Instruções
                  </Link>
                  <Link
                    to="/prescriptions"
                    onClick={() => setMenuOpen(false)}
                    className="block px-4 py-2 text-sm text-foreground hover:bg-muted transition-colors"
                  >
                    Prescrições
                  </Link>
                  <hr className="my-1 border-border" />
                  <button
                    onClick={handleLogout}
                    className="w-full text-left px-4 py-2 text-sm text-red-500 hover:bg-muted transition-colors"
                  >
                    Sair
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link to="/login" className="hidden md:inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-primary bg-transparent border border-primary rounded-[10px] hover:bg-[var(--mp-forest)] hover:text-white hover:border-[var(--mp-forest-l)] hover:shadow-[0_6px_20px_rgba(28,56,41,0.35)] hover:-translate-y-[1px] active:translate-y-0 active:shadow-none transition-all">
                Acessar Sistema
              </Link>
              <Link to="/signup" className="btn-primary-landing px-4 py-2 text-sm font-medium shadow-sm">
                Criar Conta
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
