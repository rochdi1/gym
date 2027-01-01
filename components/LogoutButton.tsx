'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.push('/login');
      router.refresh();
    }
  }

  return (
    <button
      onClick={logout}
      disabled={busy}
      className="text-sm text-muted hover:text-foreground disabled:opacity-50"
    >
      {busy ? '…' : 'Log out'}
    </button>
  );
}
