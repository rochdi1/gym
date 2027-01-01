import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import type { SessionUser } from '@/lib/auth/authorize';

/**
 * Server-side guard for protected pages. Redirects to /login when there is
 * no valid session. Pages using this must read cookies dynamically, so call
 * it inside a <Suspense> boundary when Cache Components is enabled.
 */
export async function requirePageUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  return user;
}
