require('dotenv').config();
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const p = new Pool({ connectionString: process.env.DATABASE_URL });

async function test() {
  const email = 'admin@company.com';
  const testPassword = 'Admin@123';
  
  const r = await p.query('SELECT email, password_hash, is_active FROM users WHERE email = $1', [email]);
  if (!r.rows.length) { console.log('User not found'); p.end(); return; }
  
  const user = r.rows[0];
  console.log('Email:', user.email);
  console.log('Is Active:', user.is_active);
  console.log('Hash:', user.password_hash);
  console.log('Hash length:', user.password_hash.length);
  
  const match = await bcrypt.compare(testPassword, user.password_hash);
  console.log('Password "' + testPassword + '" matches:', match);
  
  p.end();
}
test();