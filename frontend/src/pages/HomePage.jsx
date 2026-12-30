import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Mic2, Sprout } from 'lucide-react';
import Field from '../components/forms/Field.jsx';
import PageTitle from '../components/common/PageTitle.jsx';
import { cropOptions, districtsByState, stateOptions } from '../data/demoMarkets.js';
import { useApp } from '../hooks/AppContext.jsx';
import { messages } from '../locales/translations.js';
import { formatINR } from '../utils/format.js';

const scopes = [
  ['DISTRICT', 'withinDistrict', 'scopeDistrictHint'],
  ['STATE', 'withinState', 'scopeStateHint'],
  ['MULTIPLE_STATES', 'selectedStates', 'scopeSelectedHint'],
  ['ALL_INDIA', 'allIndia', 'scopeAllHint'],
];

export default function HomePage() {
  const { input, setInput, runComparison, loading, error, language } = useApp();
  const [validation, setValidation] = useState({});
  const [voiceNotice, setVoiceNotice] = useState(false);
  const navigate = useNavigate();
  const t = messages[language];
  const localIncome = Number(input.quantity || 0) * Number(input.localOffer || 0);

  function update(field, value) {
    setInput((current) => ({ ...current, [field]: value }));
    setValidation((current) => ({ ...current, [field]: '' }));
  }

  function validate() {
    const next = {};
    if (!input.crop) next.crop = 'Choose a crop.';
    if (!input.variety.trim()) next.variety = 'Enter the crop variety.';
    if (!input.grade.trim()) next.grade = 'Enter the crop grade.';
    if (!Number.isFinite(Number(input.quantity)) || Number(input.quantity) <= 0) next.quantity = 'Quantity must be greater than zero.';
    if (!Number.isFinite(Number(input.localOffer)) || Number(input.localOffer) < 0) next.localOffer = 'Enter a valid offer.';
    if (!input.state) next.state = 'Choose a state.';
    if (!input.district) next.district = 'Choose a district.';
    if (input.scope === 'MULTIPLE_STATES' && input.states.length === 0) next.states = 'Choose at least one state.';
    return next;
  }

  async function submit(event) {
    event.preventDefault();
    const next = validate();
    setValidation(next);
    if (Object.keys(next).length) return;
    try {
      await runComparison(input);
      navigate('/compare');
    } catch { /* The provider keeps the live error visible on this page. */ }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pt-11 lg:px-8">
      <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)] lg:gap-12">
        <section className="lg:sticky lg:top-28">
          <div className="mb-5 inline-flex items-center gap-2 rounded-lg border border-green-200 bg-secondary px-3 py-2 text-xs font-semibold text-leaf"><Sprout size={16} />{t.farmerLead}</div>
          <h1 className="max-w-xl text-[32px] font-bold leading-[1.16] tracking-tight text-ink sm:text-[42px]">{t.title}</h1>
          <p className="mt-4 max-w-lg text-base leading-7 text-muted">{t.subtitle}</p>
          <button type="button" onClick={() => setVoiceNotice(true)} className="mt-5 flex w-full items-center justify-between rounded-xl border border-green-200 bg-white p-4 text-left shadow-soft transition hover:border-leaf focus-ring sm:max-w-sm" aria-describedby="voice-note">
            <span className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-full bg-secondary text-leaf"><Mic2 size={20} /></span><span><span className="block text-sm font-bold text-ink">{t.voice}</span><span id="voice-note" className="mt-0.5 block text-xs text-muted">{t.voiceUnavailable}</span></span></span><ArrowRight size={17} className="text-muted" />
          </button>
          {voiceNotice && <p className="mt-2 text-xs text-muted" role="status">Voice input is planned for a later phase. You can fill the form below.</p>}
          <div className="mt-6 hidden items-center gap-2 text-xs text-muted lg:flex"><span className="grid h-6 w-6 place-items-center rounded-full bg-green-100 text-leaf"><Check size={14} /></span>Clear prices, costs, and data sources before you decide.</div>
        </section>

        <form onSubmit={submit} noValidate className="rounded-2xl border border-line bg-white p-4 shadow-soft sm:p-6">
          <PageTitle title={t.inputHeading} subtitle={t.inputIntro} />
          <Field label={t.crop} htmlFor="crop" error={validation.crop}>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" role="radiogroup" aria-label={t.crop}>
              {cropOptions.map((crop) => <button key={crop.name} type="button" role="radio" aria-checked={input.crop === crop.name} onClick={() => update('crop', crop.name)} className={`flex min-h-[98px] flex-col items-center justify-center gap-1 rounded-xl border p-2 text-xs font-semibold transition focus-ring ${input.crop === crop.name ? 'border-leaf bg-green-50 text-leaf ring-1 ring-leaf' : 'border-line text-ink hover:border-green-300'}`}><img src={crop.image} alt="" className="h-12 w-12" />{crop.name}</button>)}
            </div>
          </Field>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label={t.variety} htmlFor="variety" error={validation.variety}><input id="variety" value={input.variety} onChange={(event) => update('variety', event.target.value)} className="form-control" placeholder="e.g. Bhagwa" /></Field>
            <Field label={t.grade} htmlFor="grade" error={validation.grade}><select id="grade" value={input.grade} onChange={(event) => update('grade', event.target.value)} className="form-control"><option>Local</option><option>FAQ</option><option>Grade A</option><option>Grade B</option><option>Other</option></select></Field>
            <Field label={`${t.quantity} (kg)`} htmlFor="quantity" hint={t.quantityHint} error={validation.quantity}><input id="quantity" type="number" inputMode="decimal" min="0.1" step="any" value={input.quantity} onChange={(event) => update('quantity', event.target.value)} className="form-control" /></Field>
            <Field label={`${t.localOffer} (₹/kg)`} htmlFor="offer" error={validation.localOffer}><input id="offer" type="number" inputMode="decimal" min="0" step="any" value={input.localOffer} onChange={(event) => update('localOffer', event.target.value)} className="form-control" /></Field>
            <Field label={t.state} htmlFor="state" error={validation.state}><select id="state" value={input.state} onChange={(event) => { update('state', event.target.value); update('district', (districtsByState[event.target.value] || [])[0] || ''); }} className="form-control">{stateOptions.map((state) => <option key={state}>{state}</option>)}</select></Field>
            <Field label={t.district} htmlFor="district" error={validation.district}><select id="district" value={input.district} onChange={(event) => update('district', event.target.value)} className="form-control">{(districtsByState[input.state] || []).map((district) => <option key={district}>{district}</option>)}</select></Field>
            <Field label={t.date} htmlFor="date" hint={t.dateHint}><input id="date" type="date" value={input.expectedSellingDate} onChange={(event) => update('expectedSellingDate', event.target.value)} min={new Date().toISOString().slice(0, 10)} className="form-control" /></Field>
          </div>

          <fieldset className="mt-6 border-t border-line pt-5">
            <legend className="mb-3 text-sm font-semibold text-ink">{t.searchArea}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {scopes.map(([value, key, hint]) => <button key={value} type="button" onClick={() => update('scope', value)} className={`min-h-[78px] rounded-xl border px-3 py-2 text-left transition focus-ring ${input.scope === value ? 'border-leaf bg-green-50 ring-1 ring-leaf' : 'border-line hover:border-green-300'}`}><span className="block text-xs font-bold text-ink">{t[key]}</span><span className="mt-1 block text-[10px] leading-4 text-muted">{t[hint]}</span></button>)}
            </div>
          </fieldset>
          {input.scope === 'MULTIPLE_STATES' && <Field className="mt-4" label={t.chooseStates} error={validation.states}><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{stateOptions.map((state) => <label key={state} className="flex min-h-10 items-center gap-2 rounded-lg border border-line px-2.5 text-xs font-medium text-ink hover:bg-wash"><input type="checkbox" checked={input.states.includes(state)} onChange={(event) => update('states', event.target.checked ? [...input.states, state] : input.states.filter((item) => item !== state))} className="h-4 w-4 accent-leaf" />{state}</label>)}</div></Field>}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-wash px-4 py-3"><div><p className="text-xs text-muted">{t.localIncome}</p><p className="mt-0.5 text-xl font-bold text-ink" aria-live="polite">{formatINR(localIncome)}</p></div><span className="text-xs text-muted">{input.quantity || 0} kg × ₹{input.localOffer || 0}/kg</span></div>
          {error && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800" role="alert">{error}</p>}
          <button type="submit" disabled={loading} className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-leaf px-5 text-sm font-bold text-white transition hover:bg-leaf-dark focus-ring disabled:cursor-wait disabled:opacity-70">{loading ? t.loadingResults : t.compareBtn}<ArrowRight size={17} /></button>
        </form>
      </div>
    </main>
  );
}
