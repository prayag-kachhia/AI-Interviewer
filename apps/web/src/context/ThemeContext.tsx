import React, { createContext, useContext, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark' | 'graphite';

/** In the order the navbar button cycles through them. */
export const THEMES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Swiss' },
  { id: 'dark', label: 'Haute' },
  { id: 'graphite', label: 'Graphite' },
];

const isTheme = (value: string | null): value is Theme => THEMES.some((t) => t.id === value);

const readStoredTheme = (): string | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('theme') : null;
  } catch {
    return null;
  }
};

const writeStoredTheme = (theme: Theme): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('theme', theme);
    }
  } catch {
    // Storage blocked or quota exceeded; theme still updates in memory and on <html>.
  }
};

export interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'dark',
  setTheme: () => { },
  toggleTheme: () => { },
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<Theme>(() => {
    const saved = readStoredTheme();
    if (isTheme(saved)) {
      return saved;
    }
    // Respect system preference if available, default to dark for rich aesthetics
    if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme !== 'light'); // Tailwind's dark: variant; Graphite is dark too
    root.classList.toggle('graphite', theme === 'graphite');
    writeStoredTheme(theme);
  }, [theme]);

  const setTheme = (newTheme: Theme) => {
    setThemeState(newTheme);
  };

  const toggleTheme = () => {
    setThemeState((prev) => THEMES[(THEMES.findIndex((t) => t.id === prev) + 1) % THEMES.length].id);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
