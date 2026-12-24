export function FootballIcon({ className = "" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
      <path d="m12 7-3.1 2.2 1.2 3.8h3.8l1.2-3.8L12 7ZM5 9.5l3.9-.3M15.1 9.2l3.9.3M10.1 13l-2.2 3.3M13.9 13l2.2 3.3M7.9 16.3l-.2 2.1M16.1 16.3l.2 2.1M12 7V3" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export function CardsIcon({ className = "" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="4" y="5" width="10" height="14" rx="1.5" fill="#facc15" />
      <rect x="11" y="3" width="9" height="14" rx="1.5" fill="#ef4444" stroke="#0f172a" strokeWidth="1" />
    </svg>
  );
}

export function MatchControlNavigation({ value, onChange, substitutions = false, penaltyShootout = false }) {
  const items = [
    { id: "match", label: "Match control", icon: SlidersHorizontal },
    { id: "goals", label: "Goals", icon: FootballIcon },
    { id: "cards", label: "Cards", icon: CardsIcon },
    ...(substitutions ? [{ id: "substitutions", label: "Substitutions", icon: ArrowLeftRight }] : []),
    { id: "events", label: "Events & history", icon: ClipboardList },
  ];
  return (
    <nav aria-label="Match controls" className="flex flex-wrap gap-2 rounded-xl border border-slate-700 bg-[#101b30] p-2">
      {items.map(({ id, label, icon: Icon }) => {
        const disabled = penaltyShootout && (id === "cards" || id === "substitutions");
        return <button key={id} type="button" aria-pressed={value === id} disabled={disabled} title={disabled ? "Only penalty events are available during a shootout" : undefined} onClick={() => onChange(id)} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${value === id ? "bg-green-600 text-white" : "text-slate-200 hover:bg-slate-700"}`}>
          <Icon className="size-4 shrink-0" aria-hidden="true" />{label}
        </button>;
      })}
    </nav>
  );
}
import { ArrowLeftRight, ClipboardList, SlidersHorizontal } from "lucide-react";

