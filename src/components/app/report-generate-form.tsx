"use client";

import { useActionState } from "react";
import { generateReportAction, type ReportState } from "@/server/insights-actions";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Sparkles } from "lucide-react";

export function ReportGenerateForm() {
  const [state, action, pending] = useActionState<ReportState, FormData>(generateReportAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <Select name="days" defaultValue="7" className="h-10 w-36" aria-label="期間">
        <option value="7">直近7日</option>
        <option value="30">直近30日</option>
      </Select>
      <Button type="submit" disabled={pending} data-testid="generate-report">
        <Sparkles className="h-4 w-4" />
        {pending ? "AIがレポートを作っています…" : "今すぐレポートを作る"}
      </Button>
      {state.error && <span className="text-sm text-danger" role="alert">{state.error}</span>}
    </form>
  );
}
