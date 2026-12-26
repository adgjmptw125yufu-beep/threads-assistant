"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getSessionUserId } from "@/lib/auth/session";
import { conceptSchema } from "@/lib/concept";

export interface ConceptFormState {
  errors?: Record<string, string>;
  saved?: boolean;
}

export async function saveConcept(_prev: ConceptFormState, formData: FormData): Promise<ConceptFormState> {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const parsed = conceptSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
    return { errors };
  }
  // 空にした項目は null で上書きする（undefined のままだと前の内容が残る）
  const { target, what, tone, strengths, ngWords, ...rest } = parsed.data;
  const data = {
    target,
    what,
    tone,
    strengths,
    ngWords,
    accountName: rest.accountName ?? null,
    bio: rest.bio ?? null,
    character: rest.character ?? null,
    goal: rest.goal ?? null,
    pains: rest.pains ?? null,
    emotionalValue: rest.emotionalValue ?? null,
    usp: rest.usp ?? null,
    funnel: rest.funnel ?? null,
    avoid: rest.avoid ?? null,
    offer: rest.offer ?? null,
    samplePosts: rest.samplePosts ?? null,
  };
  const existed = await prisma.conceptProfile.findUnique({ where: { userId } });
  await prisma.conceptProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  revalidatePath("/dashboard");
  if (!existed && formData.get("onboarding") === "1") redirect("/dashboard");
  return { saved: true };
}
