import Link from "next/link";
import type { ConceptProfile } from "@prisma/client";
import { CONCEPT_COUNT, countFilled, splitSamplePosts } from "@/lib/concept-fields";

/** 投稿を作る画面に出す「アカウント設計に沿って作ります」の案内 */
export function ConceptNote({ concept }: { concept: ConceptProfile }) {
  const filled = countFilled(concept);
  const samples = splitSamplePosts(concept.samplePosts).length;
  return (
    <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm" data-testid="concept-note">
      <p>
        <span className="font-medium">アカウント設計に沿って書きます</span>（{filled} / {CONCEPT_COUNT} 項目を記入済み{samples > 0 && `・お手本の投稿 ${samples}件`}）{" "}
        <Link href="/onboarding/concept" className="text-coral hover:underline">
          {filled < CONCEPT_COUNT ? "残りを埋める" : "見直す"}
        </Link>
      </p>
    </div>
  );
}
