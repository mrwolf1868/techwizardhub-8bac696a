/** TECHWOLFpro mark: a geometric wolf head over a gold square. */
export const BrandMark = ({ size = 36, className = "" }: { size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" className={className} role="img" aria-label="TECHWOLFpro">
    <rect width="64" height="64" rx="12" fill="hsl(var(--primary))" />
    <path d="M14 12 L25 24 L39 24 L50 12 L50 34 L42 48 L32 54 L22 48 L14 34 Z" fill="hsl(var(--primary-foreground))" />
    <path d="M22 32 L29 35 L25 37 Z M42 32 L35 35 L39 37 Z" fill="hsl(var(--primary))" />
    <path d="M28 44 L32 48 L36 44 Z" fill="hsl(var(--primary))" />
  </svg>
);
