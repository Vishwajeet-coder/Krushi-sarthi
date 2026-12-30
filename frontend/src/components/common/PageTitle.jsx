export default function PageTitle({ eyebrow, title, subtitle, actions }) {
  return <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div>{eyebrow && <p className="mb-1.5 text-xs font-bold uppercase tracking-[.12em] text-leaf">{eyebrow}</p>}<h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{title}</h1>{subtitle && <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">{subtitle}</p>}</div>{actions}</div>;
}
