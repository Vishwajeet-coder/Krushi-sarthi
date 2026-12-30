import { createContext, useContext, useMemo, useState } from 'react';
import { compareMarkets } from '../services/comparisonService.js';

const AppContext = createContext(null);

const initialInput = {
  crop: 'Pomegranate', variety: 'Other', grade: 'Local', quantity: '1000', localOffer: '50',
  state: 'Maharashtra', district: 'Pune', expectedSellingDate: '', scope: 'STATE', states: ['Maharashtra'],
};

export function AppProvider({ children }) {
  const [input, setInput] = useState(initialInput);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [language, setLanguage] = useState('en');
  const [sortBy, setSortBy] = useState('netIncome');
  const [manualQuotes, setManualQuotes] = useState({});

  async function runComparison(nextInput = input, options = {}) {
    setLoading(true);
    setError('');
    try {
      const nextResults = await compareMarkets(nextInput, options);
      setInput(nextInput);
      setResults(nextResults);
      if (options.manualQuote) setManualQuotes((current) => ({ ...current, ...options.manualQuote }));
      return nextResults;
    } catch (requestError) {
      setError(requestError.message || 'The market comparison could not be completed.');
      throw requestError;
    } finally {
      setLoading(false);
    }
  }

  const value = useMemo(() => ({
    input, setInput, results, loading, error, language, setLanguage, sortBy, setSortBy, manualQuotes,
    runComparison,
  }), [input, results, loading, error, language, sortBy, manualQuotes]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside AppProvider');
  return context;
}
