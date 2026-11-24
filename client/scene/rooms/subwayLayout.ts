/** Where the hanging signs of the platform are. No drawing code here, so anything may read it (signs, headroom, tests). */
/** Black overhead signs along the platform: some name where the trains are heading (drawn live), the rest nag. */
export const OVERHEAD_Z = 604.2;
export const HEADING_SIGNS: readonly { x: number; z: number }[] = [210, 232, 256].map((x) => ({ x, z: OVERHEAD_Z }));
export const RULE_SIGN_XS = [220, 244, 268];
/** Departure boards hang across the platform, so they read as you walk along it. Their faces are drawn live. */
export const BOARD_SIZE = { w: 2.6, h: 1, y: 2.36 } as const;
export const DEPARTURE_BOARDS: readonly { x: number; z: number }[] = [214.5, 227, 239, 251].map((x) => ({ x, z: 603.55 }));
/** Half the length of an overhead sign along the platform, and the height of its underside. */
export const OVERHEAD = { half: 1.85, bottom: 2.27 } as const;
