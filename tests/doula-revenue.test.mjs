import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fields, readValue, regulatory, simulate } from '../assets/resources/doula-revenue-model.js';

const defaults = Object.fromEntries(fields.map(field => [field.key,field.initial]));
const run = values => simulate({ ...defaults, ...values });
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.00001);
test('requested example preserves decimals until display', () => {
  const result = run({});
  assert.equal(result.individual,1500);
  assert.equal(result.collective,600);
  assert.equal(result.activeMonth,2100);
  assert.equal(result.annual,23100);
  close(result.deductions,5959.8);
  assert.equal(result.annualExpenses,2400);
  close(result.annualIncome,14740.2);
  close(result.averageIncome,1228.35);
  close(result.required,20400/(11*0.742));
  close(result.gap,-271.65);
});
test('handles zero income with and without expenses', () => {
  assert.equal(run({sessions:0,workshops:0,expenses:0}).averageIncome,0);
  assert.equal(run({sessions:0,workshops:0}).averageIncome,-200);
});
test('French decimals, blank fields, negative and out-of-range values are handled', () => {
  const price = fields.find(f => f.key === 'sessionPrice');
  assert.equal(readValue('1\u202f234,56',price).value,1234.56);
  assert.equal(readValue('1.20',price).value,1.2);
  for (const value of ['', '-10', '1e9', 'NaN', '1,234', '1000001']) assert.ok(readValue(value,price).error);
  assert.ok(run({months:0}).errors.months);
  assert.ok(run({months:13}).errors.months);
  assert.ok(run({sessions:'4,5'}).errors.sessions);
  assert.ok(run({socialRate:'99,8',trainingRate:'0,2'}).errors.socialRate);
  assert.ok(Number.isFinite(run({socialRate:'99,99',trainingRate:0}).required));
});
test('threshold alerts compare annualized activity strictly above the references', () => {
  const annual = value => run({sessions:0,workshops:0,other:value,months:1}).thresholds;
  for (const [key,limit] of Object.entries({vatBase:regulatory.vatBase,vatUpper:regulatory.vatUpper,micro:regulatory.micro})) {
    assert.equal(annual(limit)[key],false);
    assert.equal(annual(limit+0.01)[key],true);
  }
  assert.ok(run({sessions:10000,sessionPrice:1000000,workshops:10000,attendees:10000,attendeePrice:1000000}).annual > 1e15);
});
