"use client";

import { useEffect, useState } from 'react';
import { apiCall } from './api';
import type { StoredUser } from './auth';

export function useCurrentUser() {
  const [user, setUser] = useState<StoredUser | null>(null);
  useEffect(() => {
    let controller: AbortController;
    function refresh() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      apiCall<StoredUser>('/api/auth/me', { signal, cache: 'no-store' })
        .then(profile => { if (!signal.aborted) setUser(profile); })
        .catch(() => { if (!signal.aborted) setUser(null); });
    }
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return user;
}
