const test=require('node:test');const assert=require('node:assert');const fs=require('node:fs');
test('owner numbers visible honest',()=>{const s=fs.readFileSync('apps/web/admin.html','utf8');assert.match(s,/Cost per saved request/);assert.match(s,/Requests waiting for follow-up/);assert.match(s,/never an invented number/);});
test('owner audit verdict honest',()=>{const s=fs.readFileSync('docs/OWNER-AUDIT.md','utf8');assert.match(s,/would NOT go live/);});
