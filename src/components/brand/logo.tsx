import { cn } from "@/lib/utils";

/**
 * ClaimCheck AI brand logo — shield + checkmark + AI circuit nodes.
 * Original vector design, consistent across the application.
 */

export function LogoMark({ className, size = 36 }: { className?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={cn("shrink-0", className)}
      role="img"
      aria-label="ClaimCheck AI logo"
    >
      <defs>
        <linearGradient id="cc-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FF7849" />
          <stop offset="1" stopColor="#A3E635" />
        </linearGradient>
      </defs>
      <path
        d="M32 5 L51 12 v13 c0 12-8.5 20.5-19 24.6 C21.5 45.5 13 37 13 25.5 V12 Z"
        fill="none"
        stroke="url(#cc-grad)"
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
      <path
        d="M23.5 31.5 l6.3 6.3 L41.5 25"
        fill="none"
        stroke="url(#cc-grad)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="5" r="3.4" fill="#A3E635" />
      <circle cx="51" cy="12" r="2.8" fill="#FF7849" />
      <circle cx="13" cy="12" r="2.2" fill="#FF7849" opacity="0.85" />
    </svg>
  );
}

export function LogoFull({
  className,
  size = 32,
  compact = false,
}: {
  className?: string;
  size?: number;
  compact?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-2.5 select-none", className)}>
      <LogoMark size={size} />
      {!compact && (
        <div className="leading-none">
          <div className="font-display font-extrabold tracking-tight text-[15px]">
            ClaimCheck <span className="text-ai">AI</span>
          </div>
          <div className="text-[9.5px] text-muted-foreground tracking-[0.14em] uppercase mt-1">
            Smarter Verification
          </div>
        </div>
      )}
    </div>
  );
}
