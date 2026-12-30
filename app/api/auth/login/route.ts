import { NextResponse } from 'next/server';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/drizzle/schema';
import { createSession, setSessionCookie } from '@/lib/auth/session';

/** Zod schema — CLAUDE.md: parse every external input before touching the DB. */
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

/**
 * POST /api/auth/login
 *
 * 1. Validate body with Zod
 * 2. Look up user by email (lowercased, unique index)
 * 3. Verify bcrypt password hash
 * 4. Create a DB-backed session (revocable) and set the
 *    HttpOnly, Secure, SameSite=Lax cookie
 * 5. Same generic error for unknown email and wrong password
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const validation = loginSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    const { email, password } = validation.data;

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);

    // Same error for unknown email and wrong password: no user enumeration
    if (!user) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    // Create DB-backed session + set HttpOnly/Secure/SameSite=Lax cookie
    const sessionId = await createSession(user.id);

    const res = NextResponse.json({success: true}); 
    setSessionCookie(res, sessionId); 
    return res;

  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}