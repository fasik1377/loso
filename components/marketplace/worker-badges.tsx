import { Award, Flame, Medal, ThumbsUp } from "lucide-react";
import { BADGE_LABELS, type WorkerBadge } from "@/lib/domain/ranking";
import { cx } from "@/components/ui/primitives";

const STYLE: Record<WorkerBadge, { icon: typeof Award; className: string }> = {
  TOP_RATED: { icon: Award, className: "bg-gold text-on-gold" },
  RISING_STAR: { icon: Flame, className: "bg-danger/10 text-danger" },
  MOST_HIRED: { icon: Medal, className: "bg-brand-50 text-brand" },
  RECOMMENDED: { icon: ThumbsUp, className: "bg-teal-50 text-teal-700" },
};

/** Earned worker badges (see lib/domain/ranking.ts for the rules). */
export function WorkerBadges({ badges, className, max }: { badges: WorkerBadge[]; className?: string; max?: number }) {
  if (badges.length === 0) return null;
  return (
    <span className={cx("flex flex-wrap gap-1.5", className)}>
      {badges.slice(0, max).map((b) => {
        const { icon: Icon, className: style } = STYLE[b];
        return (
          <span key={b} className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", style)}>
            <Icon className="h-3 w-3" aria-hidden="true" /> {BADGE_LABELS[b]}
          </span>
        );
      })}
    </span>
  );
}
