import { notFound } from "next/navigation";
import { loadResearch, ResearchError } from "./service";

/** ページ用: 見つからない（他人の調査を含む）ときは 404 */
export async function loadResearchOr404(userId: string, id: string) {
  try {
    return await loadResearch(userId, id);
  } catch (e) {
    if (e instanceof ResearchError) notFound();
    throw e;
  }
}
