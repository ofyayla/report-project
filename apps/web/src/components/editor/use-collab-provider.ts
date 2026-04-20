"use client";

import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { HocuspocusProvider } from "@hocuspocus/provider";

export type CollabStatus = "connecting" | "connected" | "disconnected" | "error";

export interface UseCollabProviderOptions {
  /** Format: "section:{section_id}" */
  documentName: string;
  /** JWT token for Hocuspocus authentication */
  token: string | null;
  /** Called when remote status changes */
  onStatusChange?: (status: CollabStatus) => void;
}

export interface CollabProviderResult {
  ydoc: Y.Doc;
  provider: HocuspocusProvider | null;
  status: CollabStatus;
}

const HOCUSPOCUS_URL =
  typeof window !== "undefined"
    ? (process.env.NEXT_PUBLIC_HOCUSPOCUS_URL ?? "ws://localhost:1234")
    : "ws://localhost:1234";

/**
 * Creates and manages a Hocuspocus WebSocket provider for a Y.js document.
 * The ydoc instance is stable across re-renders; provider reconnects if token changes.
 */
export function useCollabProvider({
  documentName,
  token,
  onStatusChange,
}: UseCollabProviderOptions): CollabProviderResult {
  const ydocRef = useRef<Y.Doc>(new Y.Doc());
  const providerRef = useRef<HocuspocusProvider | null>(null);
  const [status, setStatus] = useState<CollabStatus>("connecting");

  useEffect(() => {
    if (!token) return;

    const provider = new HocuspocusProvider({
      url: HOCUSPOCUS_URL,
      name: documentName,
      document: ydocRef.current,
      token,
      onStatus({ status: s }) {
        const mapped: CollabStatus =
          s === "connected" ? "connected" : s === "connecting" ? "connecting" : "disconnected";
        setStatus(mapped);
        onStatusChange?.(mapped);
      },
      onClose() {
        setStatus("disconnected");
        onStatusChange?.("disconnected");
      },
    });

    providerRef.current = provider;

    return () => {
      provider.destroy();
      providerRef.current = null;
    };
    // token ve documentName değişirse provider'ı yeniden oluştur
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentName, token]);

  return {
    ydoc: ydocRef.current,
    provider: providerRef.current,
    status,
  };
}
