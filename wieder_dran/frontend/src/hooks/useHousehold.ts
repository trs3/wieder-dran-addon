import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, setCsrf } from "../api";
import type { Snapshot } from "../types";

export function useHousehold(
  onLogout: () => void,
  onError: (error: unknown) => void,
) {
  const [signed, setSigned] = useState<boolean | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [connected, setConnected] = useState(true);
  const generation = useRef(0);

  const logout = useCallback(() => {
    // Invalidate requests started before logout, including late errors.
    generation.current += 1;
    setCsrf("");
    setSigned(false);
    setSnapshot(null);
    setSyncing(false);
    onLogout();
  }, [onLogout]);

  const refresh = useCallback(async () => {
    const request = ++generation.current;
    setSyncing(true);
    try {
      const result = await api<Snapshot>("/snapshot");
      if (request !== generation.current) return;
      setSnapshot(result);
      setConnected(true);
      return result;
    } catch (error) {
      if (request !== generation.current) return;
      if (error instanceof ApiError && error.status === 401) logout();
      else {
        setConnected(false);
        throw error;
      }
    } finally {
      if (request === generation.current) setSyncing(false);
    }
  }, [logout]);

  useEffect(() => {
    let alive = true;
    api<{ csrf: string }>("/auth")
      .then((result) => {
        if (!alive) return;
        setCsrf(result.csrf);
        setSigned(true);
      })
      .catch((error) => {
        if (!alive) return;
        setSigned(false);
        if (!(error instanceof ApiError) || error.status !== 401)
          onError(error);
      });
    return () => {
      alive = false;
    };
  }, [onError]);

  useEffect(() => {
    if (!signed) return;
    void refresh().catch(onError);
    const update = () => {
      if (document.visibilityState === "visible")
        void refresh().catch(() => {});
    };
    const interval = setInterval(update, 12000);
    window.addEventListener("focus", update);
    window.addEventListener("online", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      generation.current += 1;
      clearInterval(interval);
      window.removeEventListener("focus", update);
      window.removeEventListener("online", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [signed, refresh, onError]);

  return {
    signed,
    snapshot,
    syncing,
    connected,
    refresh,
    logout,
    setSigned,
    setConnected,
  };
}
