import { Link, NavLink } from 'react-router-dom';
import { Leaf, Languages } from 'lucide-react';
import { useApp } from '../../hooks/AppContext.jsx';
import { isDemoMode } from '../../services/comparisonService.js';
import { messages } from '../../locales/translations.js';

export default function Header() {
  const { language, setLanguage } = useApp();
  const t = messages[language];
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2.5 rounded-lg focus-ring" aria-label="Krushi Sarthi home">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-leaf text-white"><Leaf size={21} strokeWidth={2.2} /></span>
          <span className="leading-tight"><span className="block text-[15px] font-bold tracking-tight text-ink">{t.brand}</span><span className="hidden text-[11px] text-muted sm:block">{t.marketSupport}</span></span>
        </Link>
        <div className="flex items-center gap-2 sm:gap-4">
          {isDemoMode() && <span className="hidden rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[10px] font-bold tracking-wide text-amber-800 sm:inline-flex">{t.demo}</span>}
          <nav className="flex items-center gap-0.5 sm:gap-1" aria-label="Main navigation"><NavLink to="/" className={({ isActive }) => `min-h-10 rounded-lg px-1.5 py-2 text-[11px] font-medium sm:px-3 sm:text-sm ${isActive ? 'text-leaf' : 'text-muted hover:text-ink'}`}>{t.home}</NavLink><NavLink to="/compare" className={({ isActive }) => `min-h-10 rounded-lg px-1.5 py-2 text-[11px] font-medium sm:px-3 sm:text-sm ${isActive ? 'text-leaf' : 'text-muted hover:text-ink'}`}>{t.compare}</NavLink></nav>
          <button type="button" className="flex min-h-10 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-semibold text-ink hover:bg-wash focus-ring" onClick={() => setLanguage(language === 'en' ? 'mr' : 'en')} aria-label="Change language">
            <Languages size={16} className="text-leaf" />{language === 'en' ? 'मराठी' : 'English'}
          </button>
        </div>
      </div>
    </header>
  );
}
