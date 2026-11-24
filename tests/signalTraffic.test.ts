import { describe, expect, test } from 'vitest';
import { LANES, laneHit } from '../shared/hazards.ts';
import type { Lane } from '../shared/hazards.ts';
import { CROSSWALK, SIGNAL, STOP_LINE_X, flowAt, flowCount, lastCrossing, signalAt, throughAt } from '../shared/signalTraffic.ts';
import type { Flow } from '../shared/signalTraffic.ts';

const SIGNALLED = LANES.filter((l): l is Lane & { flow: Flow } => l.flow !== undefined);
const STEP = 0.05;
const CYCLES = 4;
const RED_START = 3 * SIGNAL.period + SIGNAL.go;
const times = (from: number, to: number): number[] => Array.from({ length: Math.round((to - from) / STEP) + 1 }, (_, i) => from + i * STEP);
const visible = (flow: Flow, x: number): boolean => x > flow.x0 && x < flow.x1;
const front = (flow: Flow, x: number): number => x + flow.length / 2;

describe('signalled avenue traffic', () => {
  test('every avenue lane, the bus lane included, obeys the light', () => {
    expect(SIGNALLED.map((l) => l.id)).toEqual(LANES.filter((l) => l.area === 'plaza').map((l) => l.id));
    expect(SIGNALLED.some((l) => l.kind === 'bus')).toBe(true);
    expect(LANES.filter((l) => l.area === 'street').every((l) => l.flow === undefined)).toBe(true);
  });

  test('is a pure function of time with one fixed slot per vehicle', () => {
    for (const { flow, count } of SIGNALLED) {
      expect(count).toBe(flowCount(flow));
      expect(flowAt(flow, 123.4)).toHaveLength(count);
      expect(flowAt(flow, 123.4)).toEqual(flowAt(flow, 123.4));
    }
  });

  test('a queue forms behind the stop line on red and stands still, keeping its gaps', () => {
    for (const { id, flow } of SIGNALLED) {
      const waiting = (t: number): number[] => flowAt(flow, t).filter((v) => !v.moving && visible(flow, v.x)).map((v) => v.x).sort((a, b) => b - a);
      const queue = waiting(RED_START + 5);
      expect(queue, id).toHaveLength(flow.queue);
      expect(front(flow, queue[0]), id).toBeLessThan(STOP_LINE_X);
      expect(front(flow, queue[0]), id).toBeGreaterThan(STOP_LINE_X - 1.5);
      queue.slice(1).forEach((x, i) => expect(queue[i] - x, id).toBeGreaterThan(flow.length + 1));
      expect(waiting(RED_START + 6.5), id).toEqual(queue);
    }
  });

  test('vehicles already past the stop line when the light turns red keep going and leave', () => {
    for (const { id, flow } of SIGNALLED) {
      const past = flowAt(flow, RED_START).map((v, k) => ({ ...v, k })).filter((v) => visible(flow, v.x) && front(flow, v.x) > STOP_LINE_X);
      expect(past.length, id).toBeGreaterThan(0);
      for (const { k, x } of past) {
        const later = flowAt(flow, RED_START + 2)[k];
        expect(later.x, id).toBeGreaterThanOrEqual(Math.min(flow.x1, x + flow.speed * 2 * 0.9));
        const gone = flowAt(flow, RED_START + (flow.x1 - x) / flow.speed + 1)[k];
        expect(visible(flow, gone.x), id).toBe(false);
      }
    }
  });

  test('nothing is on the zebra while WALK shows, and nothing crosses the stop line on red', () => {
    for (const { id, flow } of SIGNALLED) {
      for (const t of times(0, CYCLES * SIGNAL.period)) {
        if (!signalAt(t).walk) continue;
        const now = flowAt(flow, t);
        const soon = flowAt(flow, t + STEP);
        now.forEach((v, k) => {
          const onZebra = v.x + flow.length / 2 > CROSSWALK.x0 && v.x - flow.length / 2 < CROSSWALK.x1;
          expect(onZebra, `${id} t=${t.toFixed(2)}`).toBe(false);
          const crossed = front(flow, v.x) <= STOP_LINE_X && front(flow, soon[k].x) > STOP_LINE_X;
          expect(crossed, `${id} t=${t.toFixed(2)}`).toBe(false);
        });
      }
    }
  });

  test('the last vehicle through on amber crosses early enough to clear the zebra', () => {
    for (const { id, flow } of SIGNALLED) expect(throughAt(flow, flow.through - 1), id).toBeLessThanOrEqual(lastCrossing(flow));
  });

  test('on green the queue pulls away in order, front vehicle first', () => {
    for (const { id, flow } of SIGNALLED.filter((l) => l.flow.queue > 1)) {
      const green = 4 * SIGNAL.period;
      const order = flowAt(flow, green - 0.5).map((v, k) => ({ ...v, k })).filter((v) => !v.moving && visible(flow, v.x)).sort((a, b) => b.x - a.x).map((v) => v.k);
      const setsOff = (k: number): number => times(green, green + 6).find((t) => flowAt(flow, t)[k].moving) ?? Number.NaN;
      const starts = order.map(setsOff);
      expect(starts[0], id).toBeLessThan(green + 1);
      starts.slice(1).forEach((t, i) => expect(t, id).toBeGreaterThan(starts[i]));
    }
  });

  test('vehicles in a lane never overlap and never reverse', () => {
    for (const { id, flow } of SIGNALLED) {
      let before = flowAt(flow, 0);
      for (const t of times(STEP, CYCLES * SIGNAL.period)) {
        const now = flowAt(flow, t);
        const shown = now.map((v) => v.x).filter((x) => visible(flow, x)).sort((a, b) => a - b);
        shown.slice(1).forEach((x, i) => expect(x - shown[i], `${id} t=${t.toFixed(2)}`).toBeGreaterThan(flow.length + 0.5));
        now.forEach((v, k) => {
          if (visible(flow, v.x) && visible(flow, before[k].x)) expect(v.x, `${id} t=${t.toFixed(2)}`).toBeGreaterThanOrEqual(before[k].x);
        });
        before = now;
      }
    }
  });

  test('a standing queue hurts nobody, a vehicle driving away on red still does', () => {
    const lane = SIGNALLED[0];
    const t = RED_START + 5;
    const parked = flowAt(lane.flow, t).find((v) => !v.moving && visible(lane.flow, v.x));
    expect(parked && laneHit('plaza', parked.x, lane.z, t)).toBeNull();
    const leaving = flowAt(lane.flow, RED_START + 0.2).find((v) => v.moving && v.x > CROSSWALK.x1);
    expect(leaving && laneHit('plaza', leaving.x, lane.z, RED_START + 0.2)).not.toBeNull();
  });
});
