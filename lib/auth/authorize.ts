/**
 * Single server-side RBAC + ownership helper required by CLAUDE.md.
 * All role checks happen here, never in client code or scattered inline checks.
 */

export type RoleName = 'admin' | 'trainer' | 'member';

export const Role = {
  ADMIN: 'admin' as RoleName,
  TRAINER: 'trainer' as RoleName,
  MEMBER: 'member' as RoleName,
} as const;

/** Session user shape available after session lookup. */
export type SessionUser = { id: string; role: RoleName };

/** Roles considered staff (bypass ownership checks). Only admins bypass; trainers do NOT. */
const STAFF_ROLES: RoleName[] = [Role.ADMIN];

/** Check whether a session user has one of the required roles. */
export function hasRole(
  sessionUser: { role: RoleName } | null,
  ...roles: RoleName[]
): boolean {
  if (!sessionUser || !sessionUser.role) return false;
  return roles.includes(sessionUser.role);
}

/** Check whether a session user is staff (admin or trainer). */
export function isStaff(sessionUser: { role: RoleName } | null): boolean {
  return hasRole(sessionUser, ...STAFF_ROLES);
}

/**
 * IDOR ownership check for a single already-fetched resource.
 *
 * A member (and every non-admin) can only access rows where
 * `resource.userId === sessionUser.id`. No role bypasses this check.
 * Returns false when no resource or no session.
 */
export function checkOwnership<T extends { userId: string }>(
  resource: T | null,
  sessionUser: SessionUser | null,
): boolean {
  if (!resource || !sessionUser) return false;
  return resource.userId === sessionUser.id;
}

/**
 * Whether the requester must be restricted to their own rows at the DB level.
 * True for members, false for staff/admin. Pair with an `eq(table.userId, id)`
 * in the query when true, so IDOR is prevented by the DB filter, not post-hoc.
 */
export function requiresOwnershipScope(
  sessionUser: { role: RoleName } | null,
): boolean {
  if (!sessionUser) return true;
  return !isStaff(sessionUser);
}

/**
 * Central policy helper — `can(user, action, resource)` is the single source of
 * truth for role-based decisions in routes. Inline role-string checks elsewhere
 * are forbidden.
 */
export function can(
  sessionUser: SessionUser | null,
  action: string,
  _resource?: unknown,
): boolean {
  if (!sessionUser) return false;
  switch (action) {
    // Members book/cancel their own bookings; trainers/admins manage classes instead.
    case 'bookings:create':
    case 'bookings:cancel':
      return sessionUser.role === Role.MEMBER;
    // Any authenticated user can list their own bookings/memberships/classes.
    case 'bookings:list':
    case 'bookings:read':
    case 'memberships:list':
    case 'classes:list':
      return true;
    // Class administration (create/cancel classes) is admin-only in Phase 1.
    case 'classes:admin':
      return sessionUser.role === Role.ADMIN;
    default:
      return false;
  }
}