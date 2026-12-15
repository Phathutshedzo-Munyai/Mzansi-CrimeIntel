/** A square station marker: the product's one graphic device. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" aria-hidden="true">
      <rect x="1" y="1" width="20" height="20" rx="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5 15.5l4-4.5 3.5 2.5L17 7" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="17" cy="7" r="1.8" fill="#D9A441" />
    </svg>
  );
}
