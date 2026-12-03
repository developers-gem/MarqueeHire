'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, refreshSession, onAuthChange, setAccessToken, apiError } from './api.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = checking, null = signed out
  useEffect(() => {
    refreshSession().then(setUser).catch(() => setUser(null));
    return onAuthChange((u) => setUser(u));
  }, []);
  const login = useCallback(async (email, password) => {
    try {
      const r = await api.post('/auth/login', { email, password });
      setAccessToken(r.data.data.accessToken);
      setUser(r.data.data.user);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: apiError(e) };
    }
  }, []);
  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    setAccessToken(null);
    setUser(null);
  }, []);
  const value = useMemo(() => ({ user, login, logout, setUser, can: (p) => Boolean(user?.permissions?.includes(p)) }), [user, login, logout]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
export const useAuth = () => useContext(AuthCtx);
