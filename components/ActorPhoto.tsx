/** Round headshot, falling back to initials. Decorative: the name is always shown beside it. */
export default function ActorPhoto({ src, name, className }: { src: string | null; name: string; className: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" className={`shrink-0 rounded-full bg-bg object-cover ${className}`} />
  ) : (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full bg-bg text-xs font-medium text-muted ${className}`}
    >
      {name
        .split(/\s+/)
        .map((w) => w[0])
        .slice(0, 2)
        .join("")}
    </span>
  );
}
