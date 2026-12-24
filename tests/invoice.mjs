// Run with Node 24. No network calls, live mail or production data.
import { strict as assert } from 'node:assert';
import { stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { invoiceEmail, invoiceMarkup } from '../invoice.js';
const ts = readFileSync(new URL('../supabase/functions/send-order-confirmation/index.ts',import.meta.url),'utf8');
const js = stripTypeScriptTypes(ts.replace(/^import .*;$/gm,''));
const order = {
  id:'ESS-1234567890123', customerEmail:'buyer@example.com',
  customer:{name:'<b>Customer</b>',address:'House 5',area:'North',district:'North, Dhaka',note:'<img onerror=alert(1)>'},
  payment:{method:'cod',trxid:'private transaction'},status:'pending',
  items:[{id:1,qty:2,price:1500,ml:30,name:'Ghaf',brand:'Sample'}],
  subtotal:3000,delivery:80,tierDiscount:{pct:5,discount:150},pointsRedeemed:20,total:2910,paid:80
};
const events=new Map(), emails=[];
const user={id:'customer1',email:order.customerEmail,email_confirmed_at:'2026-01-01'};
const db={
  auth:{getUser:async()=>({data:{user}}),admin:{getUserById:async()=>({data:{user:{email:'admin@example.com',email_confirmed_at:'2026-01-01'}}})}},
  from(table){
    const filters={};let patch;
    return {
      select(){return this},eq(k,v){filters[k]=v;return this},neq(){return this},
      in(){return {data:[{id:'1',photo:'/images/first-showcase.webp'}]}},
      maybeSingle(){
        if(table==='customer_orders') return {data:filters.customer_id==='customer1' && filters.id===order.id?{id:order.id,data:order}:null};
        return {data:events.get(filters.event_key)};
      },
      insert(e){events.set(e.event_key,e);return {}},
      update(e){patch=e;return this},
      then(resolve){
        if(table==='admin_users')return resolve({data:[{user_id:'staff1'}]});
        Object.assign(events.get(filters.event_key),patch);resolve({});
      }
    };
  }
};
let handler, fail=true;
const Deno={serve:h=>handler=h,env:{get:()=>''}};
const send=async input=>{
  if(fail && input.to==='admin@example.com')throw Error('simulate outage');
  emails.push(input);
  return 'mail'+emails.length;
};
new Function('Deno','createClient','sendResendEmail','corsFor','rejectedCorsHeaders','invoiceEmail',js)(Deno,()=>db,send,()=>({}),{},invoiceEmail);
const invoke=()=>handler(new Request('https://example.com/',{method:'POST',body:JSON.stringify({orderId:order.id,to:'other@example.com'})}));
user.id='another';
assert.equal((await invoke()).status,404);
assert.equal(emails.length,0);
user.id='customer1';
assert.equal((await invoke()).status,202);
fail=false;
assert.equal((await invoke()).status,200);
assert.equal((await invoke()).status,200);
assert.deepEqual(emails.map(e=>e.to),['buyer@example.com','admin@example.com']);
assert.equal(new Set(emails.map(e=>e.idempotencyKey)).size,2);
assert.equal([...events.values()].filter(e=>e.status==='sent').length,2);
for(const {html} of emails){
  for(const part of ['INV-'+order.id,'৳2,830','৳2,910','৳150','Essentra Points','https://www.myessentra.live/images/essentra-crown-240.png','https://www.myessentra.live/images/first-showcase.webp','&lt;b&gt;Customer','House 5, North, Dhaka'])assert.ok(html.includes(part),part);
  assert.doesNotMatch(html,/<img onerror|private transaction|North, North/);
}
assert.doesNotMatch(emails[0].html,/admin\/orders/);
assert.match(emails[1].html,/admin\/orders/);
assert.match(invoiceMarkup({...order,paid:2910}),/>Paid<\/span>/);
assert.match(invoiceMarkup({...order,paid:0}),/>Unpaid<\/span>/);
assert.match(invoiceMarkup({...order,invoiceNo:'LEGACY',tierDiscount:null,coupon:{code:'TEST',discount:150}}),/LEGACY[\s\S]*Coupon TEST/);
assert.match(invoiceMarkup({...order,status:'cancelled'}),/Cancelled[\s\S]*Due[\s\S]*৳0/);
console.log('PASS: ownership, two recipients, partial failure, retries, logo, photos, address, escaping, offers and payment states');
