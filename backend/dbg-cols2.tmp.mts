import { query } from './src/config/database.js';
const cols = await query<{ Field: string }>('SHOW COLUMNS FROM mission_orders');
console.log(cols.map(c => c.Field).join(', '));
process.exit(0);
