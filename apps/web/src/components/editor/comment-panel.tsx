"use client";

import { useState } from "react";
import { CheckCheck, Loader2, MessageSquarePlus, MessageSquare, CornerDownRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShimmerBlock } from "@/components/workbench-ui";
import { cn } from "@/lib/utils";
import {
  useCommentsQuery,
  useAddComment,
  useResolveComment,
  type SectionComment,
} from "@/lib/api/sections";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("tr-TR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ── Single comment (with replies) ────────────────────────────────

interface CommentItemProps {
  comment: SectionComment;
  draftId: string;
  sectionId: string;
  depth?: number;
}

function CommentItem({ comment, draftId, sectionId, depth = 0 }: CommentItemProps) {
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const addComment = useAddComment(draftId);
  const resolveComment = useResolveComment(draftId);

  const handleReply = () => {
    if (!replyText.trim()) return;
    addComment.mutate(
      { sectionId, payload: { content: replyText.trim(), parent_comment_id: comment.id } },
      { onSuccess: () => { setReplyText(""); setReplyOpen(false); } },
    );
  };

  return (
    <div className={cn("", depth > 0 && "ml-4 border-l-2 border-[rgba(23,22,19,0.06)] pl-3")}>
      <div
        className={cn(
          "rounded-lg px-3 py-2.5",
          comment.resolved
            ? "bg-[rgba(16,185,129,0.04)] opacity-60"
            : "bg-[rgba(23,22,19,0.03)]",
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[rgba(23,22,19,0.1)] text-[10px] font-bold uppercase text-foreground">
              {(comment.author_name ?? "U").charAt(0)}
            </div>
            <span className="text-[12px] font-semibold text-foreground">
              {comment.author_name ?? "Kullanıcı"}
            </span>
            <span className="text-[11px] text-[color:var(--foreground-soft)]">
              {formatTime(comment.created_at)}
            </span>
          </div>

          {!comment.resolved && depth === 0 && (
            <button
              type="button"
              onClick={() => resolveComment.mutate({ sectionId, commentId: comment.id })}
              disabled={resolveComment.isPending}
              title="Çözümlendi olarak işaretle"
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[color:var(--foreground-soft)] hover:bg-[rgba(16,185,129,0.1)] hover:text-emerald-700 disabled:pointer-events-none"
            >
              {resolveComment.isPending ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <CheckCheck className="h-3 w-3" />
              )}
              Çözümlendi
            </button>
          )}
        </div>

        <p className="mt-1.5 text-[13px] leading-5 text-foreground">{comment.content}</p>

        {comment.resolved && (
          <span className="mt-1 inline-block text-[11px] text-emerald-600">✓ Çözümlendi</span>
        )}

        {!comment.resolved && depth === 0 && (
          <button
            type="button"
            onClick={() => setReplyOpen((p) => !p)}
            className="mt-1.5 flex items-center gap-1 text-[11px] text-[color:var(--foreground-soft)] hover:text-foreground"
          >
            <CornerDownRight className="h-3 w-3" />
            Yanıtla
          </button>
        )}
      </div>

      {/* Nested replies */}
      {comment.replies?.map((r) => (
        <div key={r.id} className="mt-1.5">
          <CommentItem comment={r} draftId={draftId} sectionId={sectionId} depth={depth + 1} />
        </div>
      ))}

      {/* Reply input */}
      {replyOpen && (
        <div className="ml-4 mt-2 flex gap-2">
          <textarea
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Yanıt yazın…"
            rows={2}
            className="flex-1 resize-none rounded-lg border border-border bg-white px-3 py-2 text-[13px] placeholder:text-[color:var(--foreground-soft)] focus:outline-none focus:ring-1 focus:ring-blue-400"
          />
          <div className="flex flex-col gap-1">
            <Button size="sm" onClick={handleReply} disabled={addComment.isPending || !replyText.trim()}>
              {addComment.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Gönder"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setReplyOpen(false)}>
              İptal
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── New comment form ──────────────────────────────────────────────

function NewCommentForm({ draftId, sectionId }: { draftId: string; sectionId: string }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const addComment = useAddComment(draftId);

  const handleSubmit = () => {
    if (!text.trim()) return;
    addComment.mutate(
      { sectionId, payload: { content: text.trim() } },
      { onSuccess: () => { setText(""); setOpen(false); } },
    );
  };

  if (!open) {
    return (
      <div className="px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex w-full items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-[13px] text-[color:var(--foreground-soft)] transition-colors hover:border-blue-300 hover:bg-[rgba(59,130,246,0.04)] hover:text-blue-600"
        >
          <MessageSquarePlus className="h-4 w-4" />
          Yorum ekle…
        </button>
      </div>
    );
  }

  return (
    <div className="border-b border-border px-4 py-3">
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Yorumunuzu yazın…"
        rows={3}
        className="w-full resize-none rounded-lg border border-border bg-white px-3 py-2 text-[13px] placeholder:text-[color:var(--foreground-soft)] focus:outline-none focus:ring-1 focus:ring-blue-400"
      />
      <div className="mt-2 flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => { setOpen(false); setText(""); }}>
          İptal
        </Button>
        <Button size="sm" onClick={handleSubmit} disabled={addComment.isPending || !text.trim()}>
          {addComment.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Gönder"}
        </Button>
      </div>
    </div>
  );
}

// ── Main panel ────────────────────────────────────────────────────

export function CommentPanel({ draftId, sectionId }: { draftId: string; sectionId: string }) {
  const { data, isLoading } = useCommentsQuery(draftId, sectionId);

  const rootComments = data?.items.filter((c) => !c.parent_comment_id) ?? [];
  const repliesMap = data?.items.reduce<Record<string, SectionComment[]>>((acc, c) => {
    if (c.parent_comment_id) {
      (acc[c.parent_comment_id] ??= []).push(c);
    }
    return acc;
  }, {}) ?? {};

  const commentsWithReplies = rootComments.map((c) => ({
    ...c,
    replies: repliesMap[c.id] ?? [],
  }));

  return (
    <div className="flex flex-col">
      <NewCommentForm draftId={draftId} sectionId={sectionId} />

      {isLoading ? (
        <div className="space-y-3 p-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <ShimmerBlock key={i} className="h-16" />
          ))}
        </div>
      ) : !commentsWithReplies.length ? (
        <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
          <MessageSquare className="h-8 w-8 text-[color:var(--foreground-soft)] opacity-40" />
          <p className="text-[13px] text-[color:var(--foreground-soft)]">
            Henüz yorum yok.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {commentsWithReplies.map((comment) => (
            <div key={comment.id} className="px-4 py-3">
              <CommentItem comment={comment} draftId={draftId} sectionId={sectionId} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
