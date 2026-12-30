import { NextResponse } from 'next/server';
import { getSessionUser } from './session';
import type { SessionUser, RoleName } from './authorize';
import { hasRole } from './authorize';

/**
 * Central session guard for API routes.
 * Returns the authenticated user object on success, or a ready-to-return 401 response.
 */
export async function requireSession(): Promise<
  | { user: SessionUser; errorResponse: null }
  | { user: null; errorResponse: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      user: null,
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }
  return { user, errorResponse: null };
}

/**
 * Role-based access check.
 *
 * @param sessionUser - result of requireSession()
 * @param requiredRoles - array of role names that may grant access
 * @returns null when any of the roles is assigned to the session user, otherwise a ready-to-return 403 NextResponse
 */
export function requireRole(
  sessionUser: SessionUser | null,
  requiredRoles: RoleName[],
): NextResponse | null {
  if (hasRole(sessionUser, ...requiredRoles)) {
    return null;
  }
  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}
