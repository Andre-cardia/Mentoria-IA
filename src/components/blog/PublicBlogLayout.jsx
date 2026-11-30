import { Suspense, useState } from 'react';
import { Outlet } from 'react-router-dom';
import NavIcon from '../../plataforma/components/NavIcon';
import '../../styles/blog-layout.css';

const BLOG_THEME_STORAGE_KEY = 'neuralhub-blog-theme';

export default function PublicBlogLayout() {
  const [light, setLight] = useState(() => {
    try {
      return window.localStorage.getItem(BLOG_THEME_STORAGE_KEY) === 'light';
    } catch {
      return false;
    }
  });

  function toggleTheme() {
    setLight(!light);
    try {
      window.localStorage.setItem(BLOG_THEME_STORAGE_KEY, light ? 'dark' : 'light');
    } catch {
      // A alternância continua disponível durante a visita.
    }
  }

  const themeLabel = light ? 'Tema escuro' : 'Tema claro';
  const actionLabel = `Usar ${themeLabel.toLowerCase()}`;

  return (
    <div className="blog-page" data-blog-theme={light ? 'light' : 'dark'}>
      <header className="blog-public-header">
        <div className="blog-gutter">
          <a href="/" className="blog-header-brand">ZERO-TO-HERO IA</a>
          <div className="blog-header-actions">
            <button
              type="button"
              className="blog-header-control blog-theme-toggle"
              onClick={toggleTheme}
              aria-label={actionLabel}
              title={actionLabel}
            >
              <NavIcon name={light ? 'lua' : 'sol'} size={18} />
              <span>{themeLabel}</span>
            </button>
            <a href="/plataforma/login" className="blog-header-control">Entrar</a>
          </div>
        </div>
      </header>

      <Suspense fallback={<main className="blog-public-state"><span role="status">Carregando...</span></main>}>
        <Outlet />
      </Suspense>
    </div>
  );
}
