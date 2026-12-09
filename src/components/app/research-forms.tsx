"use client";

import { startTransition, useActionState, useState } from "react";
import {
  addAccountAction,
  addPostAction,
  createResearchAction,
  pickPostAction,
  selectCandidatesAction,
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

/* ---------- APIモード: 候補を選ぶ・取った投稿を参考投稿にする ---------- */

export interface CandidateView {
  id: string;
  username: string;
  profileUrl: string;
  name: string | null;
  followerCount: number | null;
  biography: string | null;
  hitCount: number;
  lookupError: string | null;
  weekly: { likes: number | null; replies: number | null; views: number | null } | null;
  hooks: string[];
  selected: boolean;
  locked: boolean;
}

export function CandidatePicker({ researchId, candidates, manualCount }: { researchId: string; candidates: CandidateView[]; manualCount: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(selectCandidatesAction, {});
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(candidates.filter((c) => c.selected).map((c) => c.id)));
  const total = chosen.size + manualCount;
  const toggle = (id: string, on: boolean) =>
    setChosen((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="researchId" value={researchId} />
      <ul className="grid gap-3 md:grid-cols-2" data-testid="candidate-list">
        {candidates.map((c) => (
          <li key={c.id}>
            <label
              className={`flex h-full gap-3 rounded-2xl border bg-white p-4 text-sm ${chosen.has(c.id) ? "border-coral/60 ring-1 ring-coral/40" : "border-border"}`}
              data-testid="candidate"
              data-username={c.username}
            >
              <input
                type="checkbox"
                name="accountId"
                value={c.id}
                checked={chosen.has(c.id)}
                onChange={(e) => toggle(c.id, e.target.checked)}
                disabled={c.locked}
                className="mt-1 h-4 w-4 shrink-0 accent-[var(--coral)]"
                aria-label={`@${c.username} を分析する`}
              />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold">@{c.username}</span>
                  {c.name && <span className="text-xs text-muted-foreground">{c.name}</span>}
                </span>
                <span className="block text-xs text-muted-foreground">
                  検索で見つかった投稿 {c.hitCount}件 ・{" "}
                  {c.followerCount != null ? `フォロワー ${c.followerCount.toLocaleString()}人` : c.lookupError ? <span className="text-warning">{c.lookupError}</span> : "プロフィール未取得"}
                </span>
                {c.weekly && (
                  <span className="block text-xs text-muted-foreground">
                    直近7日の合計: いいね{c.weekly.likes?.toLocaleString() ?? "—"}・返信{c.weekly.replies?.toLocaleString() ?? "—"}・表示{c.weekly.views?.toLocaleString() ?? "—"}
                  </span>
                )}
                {c.biography && <span className="line-clamp-2 block text-xs">{c.biography}</span>}
                {c.hooks.length > 0 && (
                  <span className="block space-y-0.5 border-l-2 border-sky/50 pl-2 text-xs text-muted-foreground">
                    {c.hooks.map((h) => (
                      <span key={h} className="line-clamp-1 block">
                        {h}
                      </span>
                    ))}
                  </span>
                )}
                {c.locked && <span className="block text-xs text-muted-foreground">参考投稿があるため外せません</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="sticky bottom-16 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-white/95 p-3 backdrop-blur md:bottom-0">
        <span className="text-sm" data-testid="chosen-count">
          {total}アカウント選択中{manualCount ? `（手入力の${manualCount}つを含む）` : ""}
          {total < 5 && <span className="ml-1 text-warning">あと{5 - total}つ選んでください</span>}
        </span>
        <Button type="submit" disabled={pending || total < 5} data-testid="select-candidates">
          {pending ? "保存中…" : "選んだアカウントで進む"}
        </Button>
        <Message state={state} />
      </div>
    </form>
  );
}

export function PickPostForm({ researchId, accountId, hitId }: { researchId: string; accountId: string; hitId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(pickPostAction, {});
  const v = (k: string) => state.values?.[k] ?? "";
  if (state.ok) {
    return (
      <p className="text-xs text-success" role="status">
        {state.ok}
      </p>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-end gap-2" data-testid="pick-form">
      <input type="hidden" name="researchId" value={researchId} />
      <input type="hidden" name="accountId" value={accountId} />
      <input type="hidden" name="hitId" value={hitId} />
      <div className="w-24 space-y-1">
        <Label htmlFor={`pick-${hitId}-likes`} className="text-xs">
          いいね数
        </Label>
        <Input id={`pick-${hitId}-likes`} name="likes" inputMode="numeric" defaultValue={v("likes")} className="h-8" required />
      </div>
      <div className="w-24 space-y-1">
        <Label htmlFor={`pick-${hitId}-replies`} className="text-xs">
          返信数
        </Label>
        <Input id={`pick-${hitId}-replies`} name="replies" inputMode="numeric" defaultValue={v("replies")} className="h-8" required />
      </div>
      <Button type="submit" size="sm" variant="secondary" disabled={pending} data-testid="pick-post">
        参考投稿にする
      </Button>
      <Message state={state} />
    </form>
  );
}
