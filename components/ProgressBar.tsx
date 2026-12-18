/** Decorative: the same numbers are always written next to it. */
export default function ProgressBar({ value, max, className = "bg-line" }: { value: number; max: number; className?: string }) {
  return (
    <span className={`block h-1.5 overflow-hidden rounded-full ${className}`} aria-hidden>
      <span
        className="block h-full rounded-full bg-accent transition-[width] duration-500"
        style={{ width: `${max ? (value / max) * 100 : 0}%` }}
      />
    </span>
  );
}
