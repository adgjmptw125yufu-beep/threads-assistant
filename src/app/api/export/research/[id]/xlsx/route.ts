import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { loadResearch, ResearchError } from "@/lib/research/service";
import { contentDisposition, researchXlsx } from "@/lib/research/export";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  try {
    const [r, user] = await Promise.all([loadResearch(userId, id), prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } })]);
    const buf = await researchXlsx(r, user.timezone);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": contentDisposition(r, "xlsx", user.timezone),
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    if (e instanceof ResearchError) return NextResponse.json({ error: "not found" }, { status: 404 });
    throw e;
  }
}
