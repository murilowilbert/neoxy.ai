import React, { createContext, useContext, useLayoutEffect, useState } from 'react';

type Theme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'light',
  toggleTheme: () => {}
});

export const THEME_CHROME_COLORS: Record<Theme, string> = {
  light: '#F6F6F4',
  dark: '#050506'
};

/**
 * Sincroniza a cor das barras nativas do navegador (Safari iOS / Chrome Android / PWA)
 * e o fundo da raiz <html>/<body> para eliminar faixas brancas no topo, rodapé e overscroll.
 */
export function applyBrowserChromeColor(color: string, mode?: Theme) {
  if (typeof document === 'undefined') return;
  const safeColor = String(color || '').trim() || THEME_CHROME_COLORS.light;
  const root = document.documentElement;
  root.style.backgroundColor = safeColor;
  if (document.body) {
    document.body.style.backgroundColor = safeColor;
  }
  if (mode) {
    root.style.colorScheme = mode;
  }

  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = safeColor;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('neoxy_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return 'light';
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    applyBrowserChromeColor(THEME_CHROME_COLORS[theme], theme);
    localStorage.setItem('neoxy_theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
