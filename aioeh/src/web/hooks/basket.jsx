'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { basketApi } from '../lib/api/services.js';
import { toApiError } from '../lib/api/client.js';

const BasketCtx = createContext(null);

/** Client-side basket state (server is the source of truth for items, prices and totals). */
export function BasketProvider({ children }) {
  const [basket, setBasket] = useState(null);
  const [status, setStatus] = useState('idle'); // idle | loading | ready | error
  const [toast, setToast] = useState(null);

  const refresh = useCallback(async () => {
    setStatus('loading');
    try {
      setBasket(await basketApi.get());
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);
  useEffect(() => void refresh(), [refresh]);

  const run = useCallback(async (fn) => {
    try {
      const b = await fn();
      setBasket(b);
      return { ok: true, basket: b };
    } catch (e) {
      return { ok: false, error: toApiError(e) };
    }
  }, []);

  const value = useMemo(
    () => ({
      basket, status, refresh, toast, setToast,
      count: basket?.count || 0,
      add: async (product, qty) => {
        const r = await run(() => basketApi.add(product.id, qty));
        if (r.ok) setToast({ name: product.name, qty, quote: product.mode === 'quote', at: Date.now() });
        return r;
      },
      update: (itemId, qty) => run(() => basketApi.update(itemId, qty)),
      remove: (itemId) => run(() => basketApi.remove(itemId)),
      setHire: (hire) => run(() => basketApi.setHire(hire)),
      clear: () => setBasket(null),
    }),
    [basket, status, refresh, toast, run],
  );
  return <BasketCtx.Provider value={value}>{children}</BasketCtx.Provider>;
}

export const useBasket = () => useContext(BasketCtx);
