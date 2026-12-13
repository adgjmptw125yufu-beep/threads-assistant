import type { PostDraft } from "@prisma/client";
import { Target } from "lucide-react";

/** 投稿案のねらい（古い1週間プランは input に入っているので、そちらも見る） */
export function draftAim(d: Pick<PostDraft, "aim" | "input">): string | null {
  return d.aim?.trim() || ((d.input as { aim?: string } | null)?.aim?.trim() ?? null) || null;
}

/** 「この投稿のねらい」。誰に・何を思い出してもらい、どんな反応をねらうか */
export function AimNote({ aim, compact = false }: { aim: string | null; compact?: boolean }) {
  if (!aim) return null;
  return (
    <div className={`rounded-xl border border-sky/40 bg-sky-soft ${compact ? "px-3 py-2" : "px-4 py-3"}`} data-testid="draft-aim">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-sky-800">
        <Target className="h-3.5 w-3.5" aria-hidden />
        この投稿のねらい
      </p>
      <p className={`mt-1 whitespace-pre-line leading-relaxed ${compact ? "text-xs" : "text-sm"}`}>{aim.replace(/。(?=\S)/g, "。\n")}</p>
    </div>
  );
}
