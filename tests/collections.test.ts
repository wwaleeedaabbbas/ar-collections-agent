import test from 'node:test';
import assert from 'node:assert/strict';
import { recordPaymentPromise } from '../src/lib/public-demo';

const invoice = {id:'INV-1',customer:'Sample',amount:100,disputed:false};
test('a payment promise stays on its invoice without changing the balance', () => {
  const updated=recordPaymentPromise(invoice,'2026-12-15','2026-11-08');
  assert.equal(updated.promiseDate,'2026-12-15');
  assert.equal(updated.amount,100);
  assert.equal('promiseDate' in invoice,false);
});
test('invalid, past, disputed and paid promises are rejected', () => {
  for(const date of ['', '2026-02-30','2026-11-07','not-a-date'])
    assert.throws(()=>recordPaymentPromise(invoice,date,'2026-11-08'),/date/i);
  assert.throws(()=>recordPaymentPromise({...invoice,disputed:true},'2026-12-15','2026-11-08'),/dispute/i);
  assert.throws(()=>recordPaymentPromise({...invoice,amount:0},'2026-12-15','2026-11-08'),/balance/i);
});
