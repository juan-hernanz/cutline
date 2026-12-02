/**
 * The same three pointers the map shows (see index.css), as inline icons.
 * Putting them in front of each mode tells people what their cursor will become.
 */
export type CursorKind = 'target' | 'shield' | 'trace'

export default function CursorIcon({ kind, size = 18 }: { kind: CursorKind; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden className="shrink-0">
      {kind === 'target' && (
        <>
          <circle cx="16" cy="16" r="8.5" strokeWidth="2" />
          <path d="M16 2v8M16 22v8M2 16h8M22 16h8" strokeWidth="2" />
          <circle cx="16" cy="16" r="1.8" fill="currentColor" stroke="none" />
        </>
      )}
      {kind === 'shield' && (
        <>
          <path d="M16 3l11 4v8c0 7-4.8 11.4-11 14C9.8 26.4 5 22 5 15V7z" strokeWidth="2" fill="currentColor" fillOpacity=".14" />
          <path d="M11 16l3.6 3.6L21.5 12" strokeWidth="2.2" />
        </>
      )}
      {kind === 'trace' && (
        <>
          <circle cx="7" cy="7" r="4.2" strokeWidth="2" />
          <circle cx="7" cy="7" r="1.4" fill="currentColor" stroke="none" />
          <path d="M11 11l11 11" strokeWidth="2" strokeDasharray="3.2 2.6" />
          <path d="M28 28l-9.5-2.6 6.9-6.9z" fill="currentColor" stroke="none" />
        </>
      )}
    </svg>
  )
}
