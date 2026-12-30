import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hash, verify } from '@node-rs/argon2';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/drizzle/schema';
import { createSession, revokeAllSessions, setSessionCookie } from '@/lib/auth/session';
import { csrfFailure } from '@/lib/auth/csrf';
import { checkRateLimit, getClientIp } from '@/lib/auth/rateLimit';

/** Zod schema — CLAUDE.md: parse every external input before touching the DB. */
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

/**
 * POST /api/auth/login
 *
 * 1. CSRF Origin/Host check
 * 2. Validate body with Zod
 * 3. Look up user by email (case-insensitive unique index)
 * 4. Verify Argon2id password hash (constant-time compare)
 * 5. Create a session (opaque token → Redis SHA-256 hash, TTL 7 days) and set HttpOnly/Secure/SameSite=Lax cookie
 * 6. Same generic error for unknown email and wrong password (no user enumeration)
 */
export async function POST(request: Request) {
  try {
    // CSRF: mutating endpoint, verify Origin/Host match
    if (csrfFailure(request)) {
      return NextResponse.json({ error: 'CSRF check failed' }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const validation = loginSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    const { email, password } = validation.data;

    // Rate-limit per client IP + email (5 attempts / 15 minutes)
    const ip = getClientIp(request);
    const key = `login:${ip}:${email}`;
    const allowed = await checkRateLimit(key, 5, 15 * 60 * 1000);
    if (!allowed) {
      return NextResponse.json({ error: 'Too many login attempts' }, { status: 429 });
    }

    const [user] = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = lower(${email})`)
      .limit(1);

    // Same error for unknown email and wrong password: no user enumeration
    if (!user) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    const validPassword = await verify(password, user.passwordHash);
    if (!validPassword) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    // Rotate all sessions for the user
    await revokeAllSessions(user.id);

    // Create session (new opaque token each login → rotation against fixation)
    const token = await createSession(user.id);

    const res = NextResponse.json({ success: true });
    setSessionCookie(res, token);
    return res;

  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
