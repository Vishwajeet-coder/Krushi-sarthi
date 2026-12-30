export default function Field({ label, htmlFor, hint, error, children, className = '' }) {
  return <div className={className}><label className="mb-1.5 block text-sm font-semibold text-ink" htmlFor={htmlFor}>{label}</label>{children}{hint && <p className="mt-1 text-xs leading-5 text-muted">{hint}</p>}{error && <p className="mt-1 text-xs font-medium text-red-700" role="alert">{error}</p>}</div>;
}
