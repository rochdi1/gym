import Link from 'next/link';
import { getSessionUser } from '@/lib/auth/session';
import { LogoutButton } from '@/components/LogoutButton';

/**
 * Top bar for authenticated pages: brand, nav links, logout.
 * Session is read server-side from the HttpOnly cookie.
 */
export async function AppHeader() {
  const user = await getSessionUser();
  if (!user) return null;

  return (
    <header className="flex items-center justify-between px-6 py-6 sm:px-10">
      <Link href="/" className="text-xl font-extrabold tracking-wide">
        PULSE
      </Link>
      <nav className="flex items-center gap-6 text-sm">
        <Link href="/" className="text-muted hover:text-foreground">
          Schedule
        </Link>
        <Link href="/bookings" className="text-accent hover:underline">
          My Bookings
        </Link>
        <LogoutButton />
      </nav>
    </header>
  );
}
