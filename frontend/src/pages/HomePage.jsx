import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Mic2, Sprout } from 'lucide-react';
import Field from '../components/forms/Field.jsx';
import PageTitle from '../components/common/PageTitle.jsx';
import { cropOptions as demoCrops, districtsByState, stateOptions } from '../data/demoMarkets.js';
import { useApp } from '../hooks/AppContext.jsx';
import { messages } from '../locales/translations.js';
import { formatINR } from '../utils/format.js';
import { api, userFacingError } from '../services/apiClient.js';
import { isDemoMode } from '../services/comparisonService.js';

const scopes = [['DISTRICT', 'withinDistrict', 'scopeDistrictHint'], ['STATE', 'withinState', 'scopeStateHint'], ['MULTIPLE_STATES', 'selectedStates', 'scopeSelectedHint'], ['ALL_INDIA', 'allIndia', 'scopeAllHint']];
const staticGrades = ['Local', 'FAQ', 'Grade A', 'Grade B', 'Other'];
const cropImages = Object.fromEntries(demoCrops.map((crop) => [crop.name.toLocaleLowerCase(), crop.image]));

export default function HomePage() {
  const { input, setInput, runComparison, loading, error, errorCode, language } = useApp();
  const [step, setStep] = useState(1);
  const [validation, setValidation] = useState({});
  const [retryOptions, setRetryOptions] = useState(0);
  const [cropChoices, setCropChoices] = useState(() => isDemoMode() ? demoCrops.map((crop) => crop.name) : []);
  const [marketStates, setMarketStates] = useState(() => isDemoMode() ? stateOptions : []);
  const [marketDistricts, setMarketDistricts] = useState([]);
  const [grades, setGrades] = useState(() => isDemoMode() ? staticGrades : []);
  const [varieties, setVarieties] = useState([]);
  const [loadingCrops, setLoadingCrops] = useState(!isDemoMode());
  const [loadingCropOptions, setLoadingCropOptions] = useState(false);
  const [loadingDistricts, setLoadingDistricts] = useState(false);
  const [optionError, setOptionError] = useState('');
  const navigate = useNavigate();
  const t = messages[language];
  const visibleError = userFacingError({ message: error, code: errorCode }, t);
  const localIncome = Number(input.quantity || 0) * Number(input.localOffer || 0);
  const farmerStates = useMemo(() => [...new Set([...stateOptions, ...marketStates])].sort((a, b) => a.localeCompare(b)), [marketStates]);
  const districtSuggestions = useMemo(() => [...new Set([...(districtsByState[input.state] || []), ...marketDistricts])].sort((a, b) => a.localeCompare(b)), [input.state, marketDistricts]);

  useEffect(() => {
    if (isDemoMode()) return undefined;
    const controller = new AbortController();
    setLoadingCrops(true); setOptionError('');
    Promise.allSettled([api.getCrops({ signal: controller.signal }), api.getStates({ signal: controller.signal })])
      .then(([cropResult, stateResult]) => {
        if (controller.signal.aborted) return;
        const names = cropResult.status === 'fulfilled' ? cropResult.value.filter((value) => typeof value === 'string' && value.trim()) : [];
        const states = stateResult.status === 'fulfilled' ? stateResult.value : [];
        setCropChoices(names);
        setMarketStates(states.filter((value) => typeof value === 'string' && value.trim()));
        if (names.length) setInput((current) => names.includes(current.crop) ? current : { ...current, crop: names[0], variety: '', grade: '' });
        else setInput((current) => ({ ...current, crop: '', variety: '', grade: '' }));
        setInput((current) => ({ ...current, states: current.states.filter((state) => states.includes(state)) }));
        const failed = [cropResult, stateResult].filter((result) => result.status === 'rejected' && result.reason?.code !== 'CANCELLED');
        if (failed.length) setOptionError(userFacingError(failed[0].reason, t) || t.optionsUnavailable);
      })
      .catch((requestError) => { if (requestError.code !== 'CANCELLED') setOptionError(userFacingError(requestError, t) || t.optionsUnavailable); })
      .finally(() => { if (!controller.signal.aborted) setLoadingCrops(false); });
    return () => controller.abort();
  }, [retryOptions]);

  useEffect(() => {
    if (isDemoMode() || !input.crop) return undefined;
    const controller = new AbortController();
    setLoadingCropOptions(true);
    Promise.all([
      api.getGrades({ commodity: input.crop }, { signal: controller.signal }),
      api.getVarieties({ commodity: input.crop }, { signal: controller.signal }),
    ]).then(([nextGrades, nextVarieties]) => {
      if (controller.signal.aborted) return;
      setGrades(nextGrades); setVarieties(nextVarieties);
      setInput((current) => {
        if (current.crop !== input.crop) return current;
        const nextGrade = nextGrades.includes(current.grade) ? current.grade : nextGrades[0] || '';
        const nextVariety = nextVarieties.includes(current.variety) ? current.variety : nextVarieties[0] || '';
        return { ...current, grade: nextGrade, variety: nextVariety };
      });
    }).catch((requestError) => {
      if (requestError.code !== 'CANCELLED') { setGrades([]); setVarieties([]); setOptionError(userFacingError(requestError, t) || t.optionsUnavailable); }
    }).finally(() => { if (!controller.signal.aborted) setLoadingCropOptions(false); });
    return () => controller.abort();
  }, [input.crop, retryOptions]);

  useEffect(() => {
    if (isDemoMode() || !input.state.trim()) { setMarketDistricts([]); return undefined; }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoadingDistricts(true);
      api.getDistricts(input.state.trim(), { signal: controller.signal })
        .then((values) => { if (!controller.signal.aborted) setMarketDistricts(values); })
        .catch((requestError) => { if (requestError.code !== 'CANCELLED') setMarketDistricts([]); })
        .finally(() => { if (!controller.signal.aborted) setLoadingDistricts(false); });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [input.state, retryOptions]);

  function update(field, value) { setInput((current) => ({ ...current, [field]: value })); setValidation((current) => ({ ...current, [field]: '' })); }
  function selectCrop(crop) {
    setInput((current) => ({ ...current, crop, variety: isDemoMode() ? current.variety : '', grade: isDemoMode() ? current.grade : '' }));
    setValidation({});
  }
  function validateStepOne() {
    const next = {};
    if (!input.crop) next.crop = t.required;
    if (!Number.isFinite(Number(input.quantity)) || Number(input.quantity) <= 0) next.quantity = t.quantityError;
    if (!Number.isFinite(Number(input.localOffer)) || Number(input.localOffer) < 0) next.localOffer = t.offerError;
    if (!isDemoMode() && loadingCropOptions) next.grade = t.loadingOptions;
    if (!input.grade) next.grade = grades.length ? t.required : t.noGrades;
    setValidation(next); return !Object.keys(next).length;
  }
  function validateStepTwo() {
    const next = {};
    if (!input.state.trim()) next.state = t.required;
    if (!input.district.trim()) next.district = t.required;
    if (input.scope === 'MULTIPLE_STATES' && input.states.length === 0) next.states = marketStates.length ? t.chooseStateError : t.noMarketStates;
    setValidation(next); return !Object.keys(next).length;
  }
  async function submit(event) {
    event.preventDefault();
    if (step === 1) { if (validateStepOne()) { setStep(2); window.scrollTo({ top: 0, behavior: 'smooth' }); } return; }
    if (!validateStepTwo()) return;
    try { const result = await runComparison(input); if (result) navigate('/compare'); } catch { /* The provider keeps a safe request message visible here. */ }
  }
  async function retryComparison() {
    try { const result = await runComparison(input); if (result) navigate('/compare'); } catch { /* Keep the error visible. */ }
  }
  const gradeChoices = isDemoMode() ? staticGrades : grades;

  return <main className="mx-auto max-w-7xl px-4 pb-8 pt-5 sm:px-6 sm:pt-8 lg:px-8">
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,.82fr)_minmax(0,1.18fr)] lg:gap-10">
      <section className="lg:sticky lg:top-24">
        <div className="flex items-center gap-2 text-xs font-bold text-leaf"><Sprout size={16} />{t.farmerLead}</div>
        <h1 className="mt-3 max-w-xl text-[30px] font-bold leading-tight tracking-tight text-ink sm:text-[38px]">{t.title}</h1>
        <p className="mt-2 max-w-lg text-sm leading-6 text-muted">{t.subtitle}</p>
        <div className="mt-4 overflow-hidden rounded-2xl border border-green-100 bg-[#eef6eb] lg:mt-6"><svg viewBox="0 0 620 270" role="img" aria-label={t.farmIllustration} className="block h-auto w-full"><rect width="620" height="270" fill="#eef6eb"/><circle cx="500" cy="57" r="28" fill="#f4ca61"/><path d="M0 165 135 85l105 80 116-100 264 118v87H0Z" fill="#c6dfb7"/><path d="m0 187 142-56 116 63 148-75 214 78v73H0Z" fill="#93bd83"/><path d="M0 224q130-74 265-4t355-8v58H0Z" fill="#5c9862"/><path d="M0 249q139-67 271-5t349-12v38H0Z" fill="#39764a"/><path d="M90 234q9-53 27-78m-18 37-19-16m28 5 20-19m138 94q8-52 27-77m-15 35-18-15m27 5 19-19m139 87q10-47 28-70m-14 32-17-14m25 5 17-17" fill="none" stroke="#f5f1cf" strokeWidth="5" strokeLinecap="round"/><path d="M403 166V99l46-29 46 29v67m-78 0v-43h64v43" fill="#fffdf6" stroke="#537b52" strokeWidth="4"/><path d="M396 101 449 65l53 36" fill="none" stroke="#537b52" strokeWidth="6" strokeLinejoin="round"/></svg></div>
        <button type="button" disabled aria-describedby="voice-note" className="mt-4 flex min-h-12 w-full cursor-not-allowed items-center gap-3 rounded-xl border border-line bg-white px-3 text-left opacity-75 sm:max-w-sm"><span className="grid h-9 w-9 place-items-center rounded-full bg-secondary text-leaf"><Mic2 size={18}/></span><span><span className="block text-sm font-bold text-ink">{t.voice}</span><span id="voice-note" className="block text-xs text-muted">{t.voiceUnavailable}</span></span><span className="ml-auto rounded-full bg-wash px-2 py-1 text-[10px] font-bold text-muted">{t.comingSoon}</span></button>
      </section>
      <form onSubmit={submit} noValidate className="overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
        <div className="border-b border-line px-4 py-4 sm:px-5"><div className="mb-3 flex items-center gap-2" aria-label={`${t.step} ${step} ${t.of} 2`}><span className={`h-2 flex-1 rounded-full ${step >= 1 ? 'bg-leaf' : 'bg-wash'}`}/><span className={`h-2 flex-1 rounded-full ${step >= 2 ? 'bg-leaf' : 'bg-wash'}`}/></div><PageTitle title={step === 1 ? t.stepCropTitle : t.stepLocationTitle} subtitle={step === 1 ? t.stepCropIntro : t.stepLocationIntro}/></div>
        <div className="p-4 sm:p-5">
          {step === 1 ? <>
            <Field label={t.crop} htmlFor="crop" error={validation.crop}>{loadingCrops ? <p className="rounded-lg bg-wash px-3 py-3 text-sm text-muted" role="status">{t.loadingCrops}</p> : cropChoices.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label={t.crop}>{cropChoices.map((crop) => <button key={crop} type="button" role="radio" aria-checked={input.crop === crop} onClick={() => selectCrop(crop)} className={`flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-xl border p-2 text-xs font-semibold focus-ring ${input.crop === crop ? 'border-leaf bg-green-50 text-leaf ring-1 ring-leaf' : 'border-line text-ink hover:border-green-300'}`}><span className="grid h-10 w-10 place-items-center">{cropImages[crop.toLocaleLowerCase()] ? <img src={cropImages[crop.toLocaleLowerCase()]} alt="" className="h-10 w-10"/> : <Sprout size={28}/>}</span>{language === 'mr' ? (demoCrops.find((item) => item.name === crop)?.marathi || crop) : crop}</button>)}</div> : <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">{t.noCrops} <button type="button" className="ml-1 font-bold underline" onClick={() => setRetryOptions((value) => value + 1)}>{t.retry}</button></div>}</Field>
            <div className="mt-4 grid gap-3 sm:grid-cols-2"><Field label={t.variety} htmlFor="variety">{isDemoMode() || !varieties.length ? <input id="variety" value={input.variety} onChange={(event) => update('variety', event.target.value)} className="form-control" placeholder={isDemoMode() ? t.varietyExample : loadingCropOptions ? t.loadingOptions : t.noVarietiesOptional} list={!isDemoMode() && varieties.length ? 'variety-options' : undefined}/> : <select id="variety" value={input.variety} onChange={(event) => update('variety', event.target.value)} className="form-control"><option value="">{t.anyVariety}</option>{varieties.map((variety) => <option key={variety}>{variety}</option>)}</select>}{!isDemoMode() && varieties.length > 0 && <datalist id="variety-options">{varieties.map((variety) => <option key={variety} value={variety}/>)}</datalist>}</Field><Field label={t.grade} htmlFor="grade" error={validation.grade}><select id="grade" value={input.grade} onChange={(event) => update('grade', event.target.value)} className="form-control" disabled={!isDemoMode() && (loadingCropOptions || !gradeChoices.length)}><option value="">{loadingCropOptions ? t.loadingOptions : t.chooseGrade}</option>{gradeChoices.map((grade) => <option key={grade}>{grade}</option>)}</select></Field><Field label={`${t.quantity} (kg)`} htmlFor="quantity" hint={t.quantityHint} error={validation.quantity}><input id="quantity" type="number" inputMode="decimal" min="0.1" step="any" value={input.quantity} onChange={(event) => update('quantity', event.target.value)} className="form-control"/></Field><Field label={`${t.localOffer} (${t.rupeesPerKg})`} htmlFor="offer" error={validation.localOffer}><input id="offer" type="number" inputMode="decimal" min="0" step="any" value={input.localOffer} onChange={(event) => update('localOffer', event.target.value)} className="form-control"/></Field></div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-green-50 px-4 py-3"><div><p className="text-xs text-muted">{t.localIncome}</p><p className="text-xl font-bold text-ink" aria-live="polite">{formatINR(localIncome)}</p></div><span className="text-xs text-muted">{input.quantity || 0} kg × {formatINR(Number(input.localOffer || 0))}/kg</span></div>
          </> : <>
            <div className="grid gap-3 sm:grid-cols-2"><Field label={t.state} htmlFor="state" error={validation.state}><input id="state" list="origin-state-options" value={input.state} onChange={(event) => { setInput((current) => ({ ...current, state: event.target.value, district: '' })); }} className="form-control" placeholder={t.typeState}/><datalist id="origin-state-options">{farmerStates.map((state) => <option key={state} value={state}/>)}</datalist><p className="mt-1 text-[10px] text-muted">{t.originLocationHint}</p></Field><Field label={t.district} htmlFor="district" error={validation.district}><input id="district" list="origin-district-options" value={input.district} onChange={(event) => update('district', event.target.value)} className="form-control" placeholder={t.typeDistrict}/><datalist id="origin-district-options">{districtSuggestions.map((district) => <option key={district} value={district}/>)}</datalist><p className="mt-1 text-[10px] text-muted">{loadingDistricts ? t.loadingOptions : t.typeDistrictHint}</p></Field><Field className="sm:col-span-2" label={t.date} htmlFor="date" hint={t.dateHint}><input id="date" type="date" value={input.expectedSellingDate} onChange={(event) => update('expectedSellingDate', event.target.value)} min={new Date().toISOString().slice(0, 10)} className="form-control"/></Field></div>
            <fieldset className="mt-5 border-t border-line pt-4"><legend className="mb-3 text-sm font-semibold text-ink">{t.searchArea}</legend><div className="grid grid-cols-2 gap-2">{scopes.map(([value, key, hint]) => <button key={value} type="button" aria-pressed={input.scope === value} onClick={() => update('scope', value)} className={`min-h-[66px] rounded-xl border px-3 py-2 text-left focus-ring ${input.scope === value ? 'border-leaf bg-green-50 ring-1 ring-leaf' : 'border-line hover:border-green-300'}`}><span className="block text-xs font-bold text-ink">{t[key]}</span><span className="mt-0.5 block text-[10px] leading-4 text-muted">{t[hint]}</span></button>)}</div></fieldset>
            {input.scope === 'MULTIPLE_STATES' && <Field className="mt-3" label={t.chooseStates} error={validation.states}>{marketStates.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{marketStates.map((state) => <label key={state} className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-2.5 text-xs font-medium text-ink hover:bg-wash"><input type="checkbox" checked={input.states.includes(state)} onChange={(event) => update('states', event.target.checked ? [...input.states, state] : input.states.filter((item) => item !== state))} className="h-4 w-4 accent-leaf"/>{state}</label>)}</div> : <p className="text-xs text-muted">{loadingCrops ? t.loadingOptions : t.noMarketStates}</p>}</Field>}
          </>}
          {optionError && <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950" role="status"><span>{optionError}</span><button type="button" onClick={() => setRetryOptions((value) => value + 1)} className="min-h-9 font-bold underline">{t.retry}</button></div>}
          {visibleError && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800" role="alert"><p>{visibleError}</p><div className="mt-2 flex gap-2"><button type="button" onClick={retryComparison} disabled={loading} className="min-h-9 rounded-lg bg-white px-3 text-xs font-bold text-red-900">{t.retry}</button><button type="button" onClick={() => { setStep(1); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="min-h-9 rounded-lg px-3 text-xs font-bold text-red-900 underline">{t.editDetails}</button></div></div>}
        </div>
        <div className="sticky bottom-0 z-10 flex gap-2 border-t border-line bg-white/95 p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:static sm:px-5"><button type="button" onClick={() => { if (step === 2) setStep(1); else window.scrollTo({ top: 0, behavior: 'smooth' }); }} className={`btn-secondary flex-1 ${step === 1 ? 'sm:invisible' : ''}`}><ArrowLeft size={16}/>{t.back}</button><button type="submit" disabled={loading || loadingCrops || (!isDemoMode() && (!cropChoices.length || loadingCropOptions || !grades.length))} className="btn-primary flex-[1.5] disabled:cursor-wait disabled:opacity-70">{step === 1 ? <>{t.continue}<ArrowRight size={16}/></> : loading ? t.loadingResults : <>{t.compareBtn}<Check size={16}/></>}</button></div>
      </form>
    </div>
  </main>;
}
