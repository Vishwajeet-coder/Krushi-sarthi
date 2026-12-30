import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Header from './components/common/Header.jsx';

const HomePage = lazy(() => import('./pages/HomePage.jsx'));
const ComparisonPage = lazy(() => import('./pages/ComparisonPage.jsx'));
const MarketDetailsPage = lazy(() => import('./pages/MarketDetailsPage.jsx'));

export default function App() {
  return <div className="min-h-screen bg-page text-ink"><Header /><Suspense fallback={<div className="mx-auto max-w-7xl px-4 py-12 text-sm text-muted" role="status">Loading page…</div>}><Routes><Route path="/" element={<HomePage />} /><Route path="/compare" element={<ComparisonPage />} /><Route path="/market/:id" element={<MarketDetailsPage />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes></Suspense><footer className="border-t border-line bg-white py-5 text-center text-[11px] text-muted">Krushi Sarthi · Market prices and cost scenarios are decision support, not a guarantee.</footer></div>;
}
