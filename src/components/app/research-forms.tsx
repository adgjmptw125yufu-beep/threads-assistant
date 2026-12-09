"use client";

import { useActionState } from "react";
import {
  addAccountAction,
  addPostAction,
  createResearchAction,
  updateAccountAction,
  updatePostAction,
  updateResearchAction,
  type FormState,
} from "@/server/research-actions";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";

function Message({ state }: { state: FormState }) {
  if (state.error) {
    return (
      <p className="whitespace-pre-line text-sm text-danger" role="alert">
        {state.error}
      </p>
    );
  }
  if (state.ok) {
    return (
      <p className="text-sm text-success" role="status">
        {state.ok}
      </p>
    );
  }
  return null;
}

/* ---------- 調査の設定 ---------- */

export function ResearchForm({ initial }: { initial?: { id: string; targetDesc: string; keywords: string[] } }) {
  const [state, action, pending] = useActionState<FormState, FormData>(initial ? updateResearchAction : createResearchAction, {});
  const v = (k: string, d?: string) => state.values?.[k] ?? d;
  return (
    <form action={action} className="space-y-4">
      {initial && <input type="hidden" name="researchId" value={initial.id} />}
      <div className="space-y-1.5">
        <Label htmlFor="targetDesc">
          競合の対象<span className="ml-1 text-coral">*</span>
        </Label>
        <Input
          id="targetDesc"
          name="targetDesc"
          defaultValue={v("targetDesc", initial?.targetDesc)}
          placeholder="例: 30〜40代の痩せにくい方向け、家でできるダイエット紹介"
          required
        />
        <p className="text-xs text-muted-foreground">どんな人に、何を発信しているアカウントを調べるか</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="keywords">
          検索キーワード<span className="ml-1 text-coral">*</span>
        </Label>
        <Input id="keywords" name="keywords" defaultValue={v("keywords", initial?.keywords.join("、"))} placeholder="例: 肩こり ストレッチ、デスクワーク 姿勢、整体" required />
        <p className="text-xs text-muted-foreground">カンマ・読点で区切って複数入力できます。Threadsのアプリで検索するときの言葉です</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} data-testid="research-submit">
          {pending ? "保存中…" : initial ? "保存する" : "はじめる"}
        </Button>
        <Message state={state} />
      </div>
    </form>
  );
}

/* ---------- アカウント ---------- */

interface AccountInitial {
  id: string;
  username: string;
  followerCount: number | null;
  followerCountCheckedOn: string | null;
  biography: string | null;
  pinnedPostUrl: string | null;
}

export function AccountForm({ researchId, initial }: { researchId: string; initial?: AccountInitial }) {
  const [state, action, pending] = useActionState<FormState, FormData>(initial ? updateAccountAction : addAccountAction, {});
  const p = initial ? `acc-${initial.id}-` : "acc-new-";
  const v = (k: string, d?: string | number | null) => state.values?.[k] ?? (d == null ? "" : String(d));
  return (
    <form action={action} key={initial ? undefined : state.resetKey} className="space-y-3" data-testid={initial ? "account-edit-form" : "account-form"}>
      <input type="hidden" name="researchId" value={researchId} />
      {initial && <input type="hidden" name="accountId" value={initial.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {!initial && (
          <div className="space-y-1.5">
            <Label htmlFor={`${p}username`}>
              アカウント名<span className="ml-1 text-coral">*</span>
            </Label>
            <Input id={`${p}username`} name="username" defaultValue={v("username")} placeholder="@seitai_tanaka またはプロフィールURL" required autoComplete="off" />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor={`${p}followerCount`}>フォロワー数</Label>
          <Input id={`${p}followerCount`} name="followerCount" inputMode="numeric" defaultValue={v("followerCount", initial?.followerCount)} placeholder="例: 12400" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${p}followerCountCheckedOn`}>フォロワー数を見た日</Label>
          <Input id={`${p}followerCountCheckedOn`} name="followerCountCheckedOn" type="date" defaultValue={v("followerCountCheckedOn", initial?.followerCountCheckedOn)} />
          <p className="text-xs text-muted-foreground">空なら今日の日付で保存します</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${p}pinnedPostUrl`}>固定投稿のURL</Label>
          <Input id={`${p}pinnedPostUrl`} name="pinnedPostUrl" defaultValue={v("pinnedPostUrl", initial?.pinnedPostUrl)} placeholder="https://www.threads.com/@…/post/…" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}biography`}>プロフィール文</Label>
        <Textarea id={`${p}biography`} name="biography" defaultValue={v("biography", initial?.biography)} placeholder="プロフィールを開いて、そのまま貼り付けてください（集客導線の分析に使います）" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending} data-testid={initial ? "account-save" : "account-add"}>
          {pending ? "保存中…" : initial ? "保存する" : "アカウントを追加"}
        </Button>
        <Message state={state} />
      </div>
    </form>
  );
}

/* ---------- 参考投稿 ---------- */

interface PostInitial {
  id: string;
  postUrl: string;
  text: string;
  postedOn: string | null;
  likes: number | null;
  replies: number | null;
  countsCheckedOn: string | null;
}

export function PostForm({ researchId, accountId, username, initial }: { researchId: string; accountId: string; username: string; initial?: PostInitial }) {
  const [state, action, pending] = useActionState<FormState, FormData>(initial ? updatePostAction : addPostAction, {});
  const p = initial ? `post-${initial.id}-` : `post-new-${accountId}-`;
  const v = (k: string, d?: string | number | null) => state.values?.[k] ?? (d == null ? "" : String(d));
  return (
    <form action={action} key={initial ? undefined : state.resetKey} className="space-y-3" data-testid={initial ? "post-edit-form" : "post-form"}>
      <input type="hidden" name="researchId" value={researchId} />
      <input type="hidden" name="accountId" value={accountId} />
      {initial && <input type="hidden" name="postId" value={initial.id} />}
      <div className="space-y-1.5">
        <Label htmlFor={`${p}postUrl`}>
          投稿URL<span className="ml-1 text-coral">*</span>
        </Label>
        <Input id={`${p}postUrl`} name="postUrl" defaultValue={v("postUrl", initial?.postUrl)} placeholder={`https://www.threads.com/@${username}/post/…`} required autoComplete="off" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}text`}>
          本文<span className="ml-1 text-coral">*</span>
        </Label>
        <Textarea id={`${p}text`} name="text" defaultValue={v("text", initial?.text)} className="min-h-28" placeholder="投稿を開いて、本文をそのまま貼り付けてください（親投稿の本文）" required />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor={`${p}likes`}>
            いいね数<span className="ml-1 text-coral">*</span>
          </Label>
          <Input id={`${p}likes`} name="likes" inputMode="numeric" defaultValue={v("likes", initial?.likes)} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${p}replies`}>
            返信数<span className="ml-1 text-coral">*</span>
          </Label>
          <Input id={`${p}replies`} name="replies" inputMode="numeric" defaultValue={v("replies", initial?.replies)} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${p}countsCheckedOn`}>数を見た日</Label>
          <Input id={`${p}countsCheckedOn`} name="countsCheckedOn" type="date" defaultValue={v("countsCheckedOn", initial?.countsCheckedOn)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${p}postedOn`}>投稿日</Label>
          <Input id={`${p}postedOn`} name="postedOn" type="date" defaultValue={v("postedOn", initial?.postedOn)} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        数字は調べた日の時点のものです。公式APIでは他の人の投稿のいいね数・返信数は取れないため、投稿を開いて見た数を入力してください。「数を見た日」が空なら今日の日付で保存します。
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending} data-testid={initial ? "post-save" : "post-add"}>
          {pending ? "保存中…" : initial ? "保存する" : "参考投稿を追加"}
        </Button>
        <Message state={state} />
      </div>
    </form>
  );
}
