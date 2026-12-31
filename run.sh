#!/bin/sh
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "Missing .env (DATABASE_URL). Create it with: DATABASE_URL=postgres://user:pass@host:5432/db"
  exit 1
fi

# Check database connectivity and existing state
node -e "
const {Pool}=require('pg');
require('dotenv').config();
const pool=new Pool({connectionString:process.env.DATABASE_URL});
(async()=>{
  try{
    const r=await pool.query('SELECT 1 AS ok');
    console.log('Database connected:', r.rows[0].ok === 1);
    const t=await pool.query(\"SELECT to_regclass('public.app_state') AS tbl\");
    console.log('app_state table exists:', t.rows[0].tbl !== null);
    if(t.rows[0].tbl){
      const s=await pool.query('SELECT state, updated_at FROM public.app_state WHERE id=1');
      console.log('Stored state exists:', s.rows.length>0, s.rows[0]?.updated_at||'');
    }
    await pool.end();
  }catch(e){console.error('Database check failed:', e.message);process.exit(1);}
})();
"

npm install --no-fund --no-audit
npm run start
