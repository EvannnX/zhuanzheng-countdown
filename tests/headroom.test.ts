import { describe, expect, test } from 'vitest';
import { capJump, headroomAt, jumpLimit } from '../client/headroom.ts';
import { DEPARTURE_BOARDS, HEADING_SIGNS } from '../client/scene/rooms/subwayLayout.ts';
import { EYE_HEIGHT, GRAVITY, JUMP_SPEED } from '../shared/constants.ts';

const APEX = (JUMP_SPEED * JUMP_SPEED) / (2 * GRAVITY);

describe('headroom', () => {
  test('in the open and in ordinary rooms a jump is never cut short', () => {
    for (const p of [{ x: 116, z: 620 }, { x: 10, z: 7 }, { x: 515, z: 610 }]) expect(jumpLimit(p)).toBeGreaterThan(APEX);
  });

  test('inside the train car the eye stays under the handrails', () => {
    const limit = jumpLimit({ x: 409, z: 601.4 });
    expect(limit).toBeLessThan(APEX);
    expect(EYE_HEIGHT + limit).toBeLessThan(1.95);
  });

  test('under a hanging sign or board the limit drops, and beside it the platform has its full height', () => {
    const board = DEPARTURE_BOARDS[1];
    const sign = HEADING_SIGNS[1];
    expect(EYE_HEIGHT + jumpLimit(board)).toBeLessThan(headroomAt(board));
    expect(headroomAt(board)).toBeLessThan(headroomAt({ x: board.x + 3, z: 601 }));
    expect(headroomAt(sign)).toBeLessThan(headroomAt({ x: sign.x, z: 601 }));
    expect(headroomAt({ x: 199, z: 602.3 })).toBeLessThan(2.3);
  });

  test('a capped jump stops rising at the limit and falls from there', () => {
    expect(capJump({ y: 0.6, speed: 2 }, 0.2)).toEqual({ y: 0.2, speed: 0 });
    expect(capJump({ y: 0.1, speed: 2 }, 0.2)).toEqual({ y: 0.1, speed: 2 });
    expect(capJump({ y: 0.6, speed: -1 }, 0.2)).toEqual({ y: 0.2, speed: -1 });
  });
});
