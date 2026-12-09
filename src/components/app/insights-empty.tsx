import { Card, CardContent } from "@/components/ui/card";

export function InsightsEmpty() {
  return (
    <Card>
      <CardContent className="p-8 text-center text-sm text-muted-foreground" data-testid="insights-empty">
        この期間の投稿がまだありません。「今すぐ取り込む」で、Threadsの過去の投稿と指標を取り込めます。
      </CardContent>
    </Card>
  );
}
