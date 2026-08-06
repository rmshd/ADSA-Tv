'use strict';

const fs = require('fs');
const path = require('path');

const supabaseEnv = path.join(__dirname, '.env.supabase.local');
const forceLocal = String(process.env.ADSA_DATA_BACKEND || '').toLowerCase() === 'local';
const forceSupabase = String(process.env.ADSA_DATA_BACKEND || '').toLowerCase() === 'supabase';
const useSupabase = forceSupabase || (!forceLocal && fs.existsSync(supabaseEnv));

if (useSupabase) {
  console.log('ADSA Updates data backend: Supabase');
  require('./server-supabase');
} else {
  console.log('ADSA Updates data backend: Local JSON/Uploads');
  require('./server-local');
}
