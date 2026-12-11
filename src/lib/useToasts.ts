import { useCallback, useEffect, useRef, useState } from "react";
import type { IconName } from "../components/Icons";

export type ToastKind = "success" | "info" | "error";

export type Toast = {
  id: number;
  kind: ToastKind;
  text: string;
  action?: { label: string; onAction: () => void };
  /** Stays until dismissed or acted on, whatever its kind. */
  sticky?: boolean;
  /** Overrides the kind's default icon. */
  icon?: IconName;
};

const MAX_TOASTS = 3;
/** Success 4s, info (with an action such as Undo) 6s; errors stay until dismissed. */
export const TOAST_DURATION_MS: Record<ToastKind, number | null> = { success: 4000, info: 6000, error: null };

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (toast: Omit<Toast, "id">) => {
      const id = nextId.current++;
      setToasts((list) => [...list, { ...toast, id }].slice(-MAX_TOASTS));
      const duration = toast.sticky ? null : TOAST_DURATION_MS[toast.kind];
      if (duration !== null) timers.current.set(id, setTimeout(() => dismiss(id), duration));
      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
  }, []);

  return { toasts, show, dismiss };
}
