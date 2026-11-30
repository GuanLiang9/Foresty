// Run: npm test   (rules in src/lib/blessing.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { blessingsByDay, blessingsOn, totalBlessings } from '../src/lib/blessing.js';
import { dayKey } from '../src/lib/util.js';

const day = (d, h = 10) => +new Date(2026, 10, d, h);
const S = (species, end, ok = true) => ({ id: end, start: end - 6e6, end, secs: 7200, species, ok });

test('one Bobo and one Jobo on the same day is one blessing', () => {
  const s = [S('bobo', day(3, 9)), S('heart', day(3, 15))];
  assert.equal(blessingsOn(s, dayKey(day(3))), 1);
  assert.equal(totalBlessings(s), 1);
});

test('the pair on different days is not blessed', () => {
  assert.equal(totalBlessings([S('bobo', day(3)), S('heart', day(4))]), 0);
});

test('each extra matched pair in a day is another blessing', () => {
  const s = [S('bobo', day(5, 8)), S('heart', day(5, 9)), S('bobo', day(5, 11)), S('heart', day(5, 13)), S('bobo', day(5, 16))];
  assert.equal(blessingsOn(s, dayKey(day(5))), 2);
});

test('withered trees and other species do not count', () => {
  const s = [S('bobo', day(6)), S('heart', day(6, 12), false), S('oak', day(6, 14))];
  assert.equal(totalBlessings(s), 0);
});

test('blessings add up across days', () => {
  const s = [S('bobo', day(1)), S('heart', day(1, 12)), S('heart', day(2)), S('bobo', day(2, 12))];
  assert.deepEqual(Object.values(blessingsByDay(s)), [1, 1]);
  assert.equal(totalBlessings(s), 2);
});
