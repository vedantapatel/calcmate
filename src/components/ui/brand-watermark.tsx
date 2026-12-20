import { cn } from '@/lib/utils/cn';

/**
 * Bespoke "ai" monogram emblem for Umiya Solutions.
 * Combines a dark obsidian squircle, brushed copper bevel,
 * sculpted interlocking "a" + "i" letterforms, and a precision AI spark node.
 */
export function UmiyaSolutionsLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('h-8 w-8', className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="aiBg" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#162033" />
          <stop offset="100%" stopColor="#070B14" />
        </linearGradient>
        <linearGradient id="aiRim" x1="2" y1="2" x2="46" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4B993" />
          <stop offset="50%" stopColor="#C26538" />
          <stop offset="100%" stopColor="#7C3415" />
        </linearGradient>
        <linearGradient id="aiLetter" x1="10" y1="12" x2="38" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#F6D5C0" />
          <stop offset="100%" stopColor="#D97742" />
        </linearGradient>
        <linearGradient id="aiSpark" x1="31" y1="9" x2="38" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFE5D4" />
          <stop offset="100%" stopColor="#D97742" />
        </linearGradient>
      </defs>

      {/* Dark obsidian badge with brushed copper rim */}
      <rect
        x="2"
        y="2"
        width="44"
        height="44"
        rx="13"
        fill="url(#aiBg)"
        stroke="url(#aiRim)"
        strokeWidth="1.6"
      />

      {/* Subtle inner precision ring */}
      <circle
        cx="24"
        cy="24"
        r="17.5"
        stroke="#FFFFFF"
        strokeOpacity="0.06"
        strokeWidth="1"
        strokeDasharray="3 3"
      />

      {/* Sculpted lowercase "a" */}
      <path
        d="M12.5 21.5C13.8 19.3 16.2 18.2 19 18.2C23.1 18.2 25.8 20.6 25.8 24.6V33.5M25.8 26.2C24.2 24.8 21.8 24.3 19.2 24.6C15.2 25.1 12.2 27.1 12.2 30.1C12.2 33 14.8 34.8 18.3 34.8C21.6 34.8 24.2 33.1 25.8 30.6"
        stroke="url(#aiLetter)"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Interlocking "i" stem */}
      <path
        d="M33.8 20.2V33.5"
        stroke="url(#aiLetter)"
        strokeWidth="3.1"
        strokeLinecap="round"
      />

      {/* Precision 4-point AI spark dot above "i" */}
      <path
        d="M33.8 10.2L34.9 13.1L37.8 14.2L34.9 15.3L33.8 18.2L32.7 15.3L29.8 14.2L32.7 13.1L33.8 10.2Z"
        fill="url(#aiSpark)"
      />
    </svg>
  );
}

export function BrandWatermark() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none fixed bottom-4 right-5 z-20 hidden sm:flex items-center gap-3 rounded-2xl border border-[#B85D32]/45 bg-gradient-to-r from-[#0B1120] via-[#121C31] to-[#0B1120] px-4 py-2 shadow-[0_8px_28px_rgba(11,17,32,0.35)] no-print"
    >
      <UmiyaSolutionsLogo className="h-7 w-7" />
      <div className="leading-none">
        <span className="block text-[8px] font-semibold uppercase tracking-[0.24em] text-[#E38B5B]">
          Powered by
        </span>
        <span
          className="block text-lg font-bold tracking-wide text-white mt-0.5"
          style={{ fontFamily: 'var(--font-cursive), cursive' }}
        >
          Umiya Solutions
        </span>
      </div>
    </div>
  );
}

export function BrandPoweredBy({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 select-none rounded-xl border border-[#B85D32]/40 bg-gradient-to-r from-[#0B1120] to-[#152036] px-3.5 py-2 shadow-sm',
        className
      )}
    >
      <UmiyaSolutionsLogo className="h-7 w-7 shrink-0" />
      <div className="leading-none">
        <span className="block text-[8px] font-semibold uppercase tracking-[0.22em] text-[#E38B5B]">
          Crafted by
        </span>
        <span
          className="block text-base font-bold tracking-wide text-white mt-0.5"
          style={{ fontFamily: 'var(--font-cursive), cursive' }}
        >
          Umiya Solutions
        </span>
      </div>
    </div>
  );
}
