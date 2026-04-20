"use client";

// Bu API yardimcisi, workspace store akisindaki istemci davranisini toplar.

import { useEffect, useState, useSyncExternalStore } from "react";

import {
  getEnvWorkspaceFallback,
  readWorkspaceContext,
  WORKSPACE_STORAGE_EVENT,
  WORKSPACE_STORAGE_KEY,
  type WorkspaceContext,
} from "./client";

let cachedFallback: WorkspaceContext | null | undefined;

function fallbackWorkspaceContext(): WorkspaceContext | null {
  if (cachedFallback !== undefined) {
    return cachedFallback;
  }
  const fallback = getEnvWorkspaceFallback();
  if (fallback.tenantId && fallback.projectId) {
    cachedFallback = {
      tenantId: fallback.tenantId,
      projectId: fallback.projectId,
    };
    return cachedFallback;
  }
  cachedFallback = null;
  return null;
}

function getWorkspaceClientSnapshot(): WorkspaceContext | null {
  return readWorkspaceContext() ?? fallbackWorkspaceContext();
}

function getWorkspaceServerSnapshot(): WorkspaceContext | null {
  return fallbackWorkspaceContext();
}

function subscribeWorkspaceContext(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === WORKSPACE_STORAGE_KEY) {
      callback();
    }
  };
  const handleLocalUpdate = () => callback();

  window.addEventListener("storage", handleStorage);
  window.addEventListener(WORKSPACE_STORAGE_EVENT, handleLocalUpdate);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(WORKSPACE_STORAGE_EVENT, handleLocalUpdate);
  };
}

export function useWorkspaceContext(): WorkspaceContext | null {
  const [hydrated, setHydrated] = useState(false);
  const workspace = useSyncExternalStore(
    subscribeWorkspaceContext,
    getWorkspaceClientSnapshot,
    getWorkspaceServerSnapshot,
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHydrated(true);
  }, []);

  return hydrated ? workspace : getWorkspaceServerSnapshot();
}
