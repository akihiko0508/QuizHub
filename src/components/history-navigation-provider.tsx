"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";

type BackHandler = () => boolean;

type HistoryNavigationContextValue = {
  registerBackHandler: (handler: BackHandler) => () => void;
  tryHandleBack: () => boolean;
};

const HistoryNavigationContext =
  createContext<HistoryNavigationContextValue | null>(null);

export function HistoryNavigationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const handlersRef = useRef(new Map<symbol, BackHandler>());

  const registerBackHandler = useCallback((handler: BackHandler) => {
    const key = Symbol();
    handlersRef.current.set(key, handler);
    return () => {
      handlersRef.current.delete(key);
    };
  }, []);

  const tryHandleBack = useCallback(() => {
    const handlers = [...handlersRef.current.values()];
    return handlers[handlers.length - 1]?.() ?? false;
  }, []);

  const value = useMemo(
    () => ({ registerBackHandler, tryHandleBack }),
    [registerBackHandler, tryHandleBack],
  );

  return (
    <HistoryNavigationContext.Provider value={value}>
      {children}
    </HistoryNavigationContext.Provider>
  );
}

export function useRegisterHistoryBack(
  handler: BackHandler,
  enabled = true,
) {
  const context = useContext(HistoryNavigationContext);

  useEffect(() => {
    if (!enabled || !context) return;
    return context.registerBackHandler(handler);
  }, [context, enabled, handler]);
}

export function useTryHandleHistoryBack() {
  const context = useContext(HistoryNavigationContext);
  return context?.tryHandleBack ?? (() => false);
}
