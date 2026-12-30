import { describe, it, expect } from 'vitest';
import {
  checkOwnership,
  hasRole,
  isStaff,
  requiresOwnershipScope,
  Role,
  type SessionUser,
} from './authorize';

const user = (id: string, role: 'admin' | 'trainer' | 'member'): SessionUser => ({
  id,
  role,
});

describe('checkOwnership (IDOR helper)', () => {
  it('allows a member to access their own data', () => {
    const sessionUser = user('u1', 'member');
    const resource = { userId: 'u1', id: 'r1' };
    expect(checkOwnership(resource, sessionUser)).toBe(true);
  });

  it('blocks a member from accessing another user\'s data', () => {
    const sessionUser = user('u1', 'member');
    const resource = { userId: 'u2', id: 'r1' };
    expect(checkOwnership(resource, sessionUser)).toBe(false);
  });

  it('blocks access when there is no session', () => {
    const resource = { userId: 'u1', id: 'r1' };
    expect(checkOwnership(resource, null)).toBe(false);
  });

  it('blocks access to a null resource', () => {
    const sessionUser = user('u1', 'member');
    expect(checkOwnership(null, sessionUser)).toBe(false);
  });

  it('blocks admin from accessing another user\'s data without explicit scope', () => {
    const sessionUser = user('u1', 'admin');
    const resource = { userId: 'u2', id: 'r1' };
    expect(checkOwnership(resource, sessionUser)).toBe(false);
  });

  it('allows admin to access their own data', () => {
    const sessionUser = user('u1', 'admin');
    const resource = { userId: 'u1', id: 'r1' };
    expect(checkOwnership(resource, sessionUser)).toBe(true);
  });

  it('blocks trainer from accessing another user\'s data', () => {
    const sessionUser = user('u1', 'trainer');
    const resource = { userId: 'u2', id: 'r1' };
    expect(checkOwnership(resource, sessionUser)).toBe(false);
  });

  it('allows trainer to access their own data', () => {
    const sessionUser = user('u1', 'trainer');
    const resource = { userId: 'u1', id: 'r1' };
    expect(checkOwnership(resource, sessionUser)).toBe(true);
  });
});

describe('hasRole / isStaff (RBAC)', () => {
  it('hasRole matches requested roles', () => {
    expect(hasRole({ role: 'admin' }, 'admin')).toBe(true);
    expect(hasRole({ role: 'member' }, 'member')).toBe(true);
    expect(hasRole({ role: 'member' }, 'admin')).toBe(false);
  });

  it('isStaff is true only for admin', () => {
    expect(isStaff({ role: 'admin' })).toBe(true);
    expect(isStaff({ role: 'trainer' })).toBe(false);
    expect(isStaff({ role: 'member' })).toBe(false);
    expect(isStaff(null)).toBe(false);
  });

  it('requiresOwnershipScope is false only for admin, true for trainer/member', () => {
    expect(requiresOwnershipScope(user('u1', 'admin'))).toBe(false);
    expect(requiresOwnershipScope(user('u1', 'trainer'))).toBe(true);
    expect(requiresOwnershipScope(user('u1', 'member'))).toBe(true);
    expect(requiresOwnershipScope(null)).toBe(true);
  });

  it('exposes Role constants', () => {
    expect(Role.ADMIN).toBe('admin');
    expect(Role.TRAINER).toBe('trainer');
    expect(Role.MEMBER).toBe('member');
  });
});
