// Rolls the surprise seeds of finished sessions (queued by the store). Signed in, the server rolls (api/seeds.js);
// signed out, the device rolls once. Either way the result and the queue removal are saved together.
import { getState, settleSeedRoll, SPEED } from '../store';
import { getAccount } from './auth';
import { api } from './api';
import { rollOnDevice, seedId } from './seeds';

let running = false;

export async function rollQueuedSeeds() {
  const acc = getAccount().status;
  if (running || acc === 'loading' || !getState().seedQueue.length) return;
  running = true;
  try {
    for (const q of [...getState().seedQueue]) {
      if (acc !== 'in' || SPEED > 1) {
        // Signed out (or demo speed, which the server would rightly refuse): one roll on the device.
        const r = rollOnDevice(q.secs / 60);
        settleSeedRoll(q.id, r && { id: seedId(q.id), ...r, at: q.end });
        continue;
      }
      try {
        const { seed } = await api('seeds', { method: 'POST', body: { session: q } });
        settleSeedRoll(q.id, seed);
      } catch (err) {
        if (err.status && err.status < 500 && err.status !== 401) settleSeedRoll(q.id, null); // refused: no seed for it
        else break; // offline, server trouble or signed out mid-way: keep it and try later
      }
    }
  } finally {
    running = false;
  }
}
