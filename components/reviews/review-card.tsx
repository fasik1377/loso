import { MessageSquareReply, ThumbsDown, ThumbsUp } from "lucide-react";
import { Stars } from "@/components/ui/status";
import { formatDate } from "@/lib/format";
import { cx } from "@/components/ui/primitives";

export interface ReviewView {
  rating: number;
  comment: string | null;
  qualityRating: number | null;
  punctualityRating: number | null;
  communicationRating: number | null;
  valueRating: number | null;
  recommend: boolean | null;
  workerReply: string | null;
  workerRepliedAt: Date | null;
  createdAt: Date;
  authorName?: string | null;
  context?: string | null;
}

const CRITERIA = [
  ["qualityRating", "Quality of work"],
  ["punctualityRating", "Punctuality"],
  ["communicationRating", "Communication"],
  ["valueRating", "Value for money"],
] as const;

/** One review: overall stars, the optional detail ratings, "would hire again", comment and the worker's reply. */
export function ReviewCard({ review: r, workerName, className }: { review: ReviewView; workerName?: string; className?: string }) {
  const details = CRITERIA.filter(([k]) => r[k] != null);
  return (
    <article className={cx("space-y-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Stars value={r.rating} />
          <span className="text-sm font-semibold text-ink">{r.rating.toFixed(1)}</span>
        </div>
        <span className="text-xs text-muted">
          {r.authorName ? `${r.authorName} · ` : ""}
          {r.context ? `${r.context} · ` : ""}
          {formatDate(r.createdAt)}
        </span>
      </div>
      {r.recommend != null && (
        <p className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium", r.recommend ? "bg-teal-50 text-teal-700" : "bg-danger/10 text-danger")}>
          {r.recommend ? <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />}
          {r.recommend ? "Would hire again" : "Would not hire again"}
        </p>
      )}
      {r.comment && <p className="whitespace-pre-line text-sm text-ink">{r.comment}</p>}
      {details.length > 0 && (
        <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {details.map(([k, label]) => (
            <div key={k} className="flex items-center gap-2 text-xs">
              <dt className="w-32 shrink-0 text-muted">{label}</dt>
              <dd className="flex flex-1 items-center gap-2">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas">
                  <span className="block h-full rounded-full bg-gold" style={{ width: `${((r[k] ?? 0) / 5) * 100}%` }} />
                </span>
                <span className="w-4 text-right font-semibold text-ink">{r[k]}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {r.workerReply && (
        <div className="rounded-xl border-l-4 border-teal bg-teal-50/60 px-3 py-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-teal-700">
            <MessageSquareReply className="h-3.5 w-3.5" aria-hidden="true" /> Reply from {workerName ?? "the worker"}
            {r.workerRepliedAt && <span className="font-normal text-muted">· {formatDate(r.workerRepliedAt)}</span>}
          </p>
          <p className="mt-1 whitespace-pre-line text-sm text-ink">{r.workerReply}</p>
        </div>
      )}
    </article>
  );
}

/** Average of each detail rating across reviews (only answered ones), for the worker profile summary. */
export function criteriaAverages(reviews: Pick<ReviewView, "qualityRating" | "punctualityRating" | "communicationRating" | "valueRating">[]) {
  return CRITERIA.map(([k, label]) => {
    const values = reviews.map((r) => r[k]).filter((v): v is number => v != null);
    return { key: k, label, average: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null, count: values.length };
  });
}
