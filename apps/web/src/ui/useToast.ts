import { useCallback, useRef, useState } from "react";

export interface ToastState {
  text: string;
  kind: "error" | "info";
}

export function useToast(ms = 2400) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef(0);
  const show = useCallback(
    (text: string, kind: ToastState["kind"] = "error") => {
      window.clearTimeout(timer.current);
      setToast({ text, kind });
      timer.current = window.setTimeout(() => setToast(null), ms);
    },
    [ms],
  );
  return { toast, show };
}
