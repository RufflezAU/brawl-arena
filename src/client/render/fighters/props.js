// Held item props. Built once and shared by every fighter: the silhouette of a
// swing changes with the weapon, the fighter's own pose does not.
import { ball, cyl, box } from './geo.js';

// Props continue the forearm (hand-local -Y) so a swing reads as reach.
export const ITEM_PARTS = {
  bat: () => [
    cyl(1.5, 2.8, 27, { pos: [0, -15, 0], color: 0x8a5226, band: 0.0 }),
    cyl(2.0, 2.0, 3, { pos: [0, -3.5, 0], color: 0x33261f, band: -0.2 }),
    cyl(3.0, 3.0, 2.4, { pos: [0, -27.5, 0], color: 0xd9a05b, band: 0.1 }),
  ],
  hammer: () => [
    cyl(1.8, 1.8, 23, { pos: [0, -13, 0], color: 0x6b3f1d, band: 0.0 }),
    box(19, 12, 13, { pos: [0, -27, 0], color: 0x9aa3b5, band: 0.0 }),
    box(21, 3, 14, { pos: [0, -21.5, 0], color: 0x565e72, band: -0.2 }),
    box(21, 3, 14, { pos: [0, -32.5, 0], color: 0x565e72, band: -0.2 }),
  ],
  blaster: () => [
    box(7, 17, 6, { pos: [0, -11, 0], color: 0x2b2f3d, band: 0.0 }),
    box(5, 6, 5, { pos: [0, -21, 0], color: 0x7df9ff, emit: 1 }),
    box(4, 7, 4, { pos: [3.5, -3, 0], color: 0x555a6b, band: -0.2 }),
  ],
  bomb: () => [
    ball(6.5, 6.5, 6.5, { pos: [0, -3, 0], color: 0x24263a, band: -0.15 }),
    cyl(1.1, 1.1, 4, { pos: [0, -11, 0], color: 0x8a8f9c }),
    ball(2, 2, 2, { pos: [0, -13.5, 0], color: 0xffb02e, emit: 1 }),
  ],
};
