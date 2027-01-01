// Temporary seed script for live manual testing (not committed).
import { Pool } from 'pg';
import { hash } from '@node-rs/argon2';

const pool = new Pool({ connectionString: 'postgres://postgres:postgres@localhost:5434/gym' });

const seed = async () => {
  const client = await pool.connect();
  try {
    const now = Date.now();

    // Users: alice (admin), bob (member) — use Argon2id hashes
    const aliceHash = await hash('password123');
    const bobHash = await hash('password456');

    const { rows: [alice] } = await client.query(
      `INSERT INTO users (email, password_hash, role, active)
       VALUES ($1,$2,'admin',true) RETURNING id`,
      ['alice@example.com', aliceHash]
    );
    const { rows: [bob] } = await client.query(
      `INSERT INTO users (email, password_hash, role, active)
       VALUES ($1,$2,'member',true) RETURNING id`,
      ['bob@example.com', bobHash]
    );

    // Classes scheduled 7 days out
    const future = new Date(now + 7 * 24 * 60 * 60 * 1000);
    const { rows: [classA] } = await client.query(
      `INSERT INTO gym_classes (name, instructor, starts_at, ends_at, capacity, status)
       VALUES ($1,$2,$3,$4,$5,'scheduled') RETURNING id`,
      ['Morning Yoga', alice.id, future, new Date(future.getTime() + 4 * 60 * 60 * 1000), 3]
    );
    const { rows: [classB] } = await client.query(
      `INSERT INTO gym_classes (name, instructor, starts_at, ends_at, capacity, status)
       VALUES ($1,$2,$3,$4,$5,'scheduled') RETURNING id`,
      ['Evening Spin', alice.id, new Date(future.getTime() + 30 * 60 * 60 * 1000), new Date(future.getTime() + 34 * 60 * 60 * 1000), 2]
    );

    // Active memberships covering the class dates
    await client.query(
      `INSERT INTO memberships (user_id, plan_type, status, start_date, end_date)
       VALUES ($1,'premium','active',NOW(),NOW() + interval '90 days'),
              ($2,'basic','active',NOW(),NOW() + interval '90 days')`,
      [alice.id, bob.id]
    );

    console.log('SEED:', { alice: alice.id, bob: bob.id, classA: classA.id, classB: classB.id });
  } finally {
    client.release();
    await pool.end();
  }
};

seed().catch((err) => { console.error(err); process.exit(1); });
