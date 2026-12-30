import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hash } from '@node-rs/argon2';
import { db } from '@/lib/db';
import { users } from '@/drizzle/schema';
import { createSession, setSessionCookie } from '@/lib/auth/session';
import { csrfFailure } from '@/lib/auth/csrf';
import { checkRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { Role } from '@/lib/auth/authorize';

/** Zod schema — parse every external input before touching the DB. */
const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
});

/**
 * POST /api/auth/register
 *
 * - Always creates a MEMBER. `role` is never accepted from the client;
 *   only an ADMIN action can change a role afterwards.
 * - Password is stored only as an Argon2id hash.
 * - Emails are normalized to lowercase (unique case-insensitive index).
 */
export async function POST(request: Request) {
  try {
    // CSRF: mutating endpoint, verify Origin/Host match
    if (csrfFailure(request)) {
      return NextResponse.json({ error: 'CSRF check failed' }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const validation = registerSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid email or password (min 8 characters)' },
        { status: 400 },
      );
    }

    const email = validation.data.email.toLowerCase();
    const { password } = validation.data;

    // Rate-limit registrations per IP (10 / 15 minutes)
    const ip = getClientIp(request);
    const key = `register:${ip}`;
    const allowed = await checkRateLimit(key, 10, 15 * 60 * 1000);
    if (!allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    // Argon2id is a memory-hard KDF — the recommended choice for passwords.
    const passwordHash = await hash(password);

    try {
      const [user] = await db
        .insert(users)
        .values({ email, passwordHash, role: Role.MEMBER, active: true })
        .returning({ id: users.id });

      // Auto-login: fresh opaque token (session rotation is inherent)
      const token = await createSession(user.id);
      const res = NextResponse.json({ success: true }, { status: 201 });
      setSessionCookie(res, token);
      return res;
    } catch (err) {
      // 23505 = unique_violation (email already registered)
      if (typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505') {
        return NextResponse.json(
          { error: 'Registration failed' },
          { status: 409 },
        );
      }
      throw err;
    }
  } catch (error) {
    console.error('Register error:', error);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}