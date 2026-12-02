/** One sentence, one big number: what a result means before any detail. */
export default function Headline({ big, children, sub }: { big: string; children: React.ReactNode; sub?: string }) {
  return (
    <div className="rise mb-4 border-l-[3px] border-cut pl-3">
      <div className="flex items-baseline gap-2.5">
        <span className="num text-[44px] font-semibold leading-none text-cut">{big}</span>
        <span className="font-serif text-[17px] leading-snug text-text">{children}</span>
      </div>
      {sub && <div className="mt-1.5 text-[12px] text-mute">{sub}</div>}
    </div>
  )
}
