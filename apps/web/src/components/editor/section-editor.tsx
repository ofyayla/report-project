"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCursor from "@tiptap/extension-collaboration-cursor";
import Placeholder from "@tiptap/extension-placeholder";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import type * as Y from "yjs";

import { MetricReferenceExtension } from "./metric-reference-extension";
import { SectionEditorToolbar } from "./section-editor-toolbar";
import { cn } from "@/lib/utils";

export interface SectionEditorProps {
  ydoc: Y.Doc;
  provider: HocuspocusProvider | null;
  /** Display name shown in collaboration cursors */
  currentUserName?: string;
  currentUserColor?: string;
  placeholder?: string;
  readOnly?: boolean;
  className?: string;
  /** Called after every content change with the Tiptap JSON */
  onChange?: (contentJson: Record<string, unknown>) => void;
}

const CURSOR_COLORS = [
  "#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899",
];

function hashColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return CURSOR_COLORS[Math.abs(hash) % CURSOR_COLORS.length]!;
}

export function SectionEditor({
  ydoc,
  provider,
  currentUserName = "Kullanıcı",
  currentUserColor,
  placeholder = "Bölüm içeriğini buraya yazın…",
  readOnly = false,
  className,
  onChange,
}: SectionEditorProps) {
  const cursorColor = currentUserColor ?? hashColor(currentUserName);

  const editor = useEditor({
    extensions: [
      // StarterKit'i collaboration ile kullanırken history extension'ı devre dışı bırakıyoruz
      // çünkü Y.js kendi undo/redo mekanizmasını yönetiyor
      StarterKit.configure({ history: false }),
      Collaboration.configure({ document: ydoc }),
      ...(provider
        ? [
            CollaborationCursor.configure({
              provider,
              user: { name: currentUserName, color: cursorColor },
            }),
          ]
        : []),
      Placeholder.configure({ placeholder }),
      MetricReferenceExtension,
    ],
    editable: !readOnly,
    onUpdate({ editor: e }) {
      onChange?.(e.getJSON() as Record<string, unknown>);
    },
  });

  if (!editor) return null;

  return (
    <div className={cn("flex flex-col rounded-lg border border-border bg-white", className)}>
      {!readOnly && <SectionEditorToolbar editor={editor} />}
      <EditorContent
        editor={editor}
        className={cn(
          "prose prose-sm max-w-none flex-1 px-6 py-5 focus:outline-none",
          "[&_.collaboration-cursor\_\_caret]:border-l-2 [&_.collaboration-cursor\_\_caret]:border-solid",
          "[&_.is-editor-empty]:before:pointer-events-none [&_.is-editor-empty]:before:float-left",
          "[&_.is-editor-empty]:before:text-[color:var(--foreground-soft)] [&_.is-editor-empty]:before:content-[attr(data-placeholder)]",
          readOnly && "cursor-default select-text",
        )}
      />
    </div>
  );
}
