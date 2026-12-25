// Thirty pictures, chosen from a pack that a model on the owner's computer drew for us in our style, Christmas 2026. CC0.
// Each frame is what goes inside one picture of `box`, with the line and the round joins that all of them share.

export interface PackPicture {
  name: string
  group: string
  words: string
  /** Of one frame, before it is made `scale` times as large. */
  box: readonly [width: number, height: number]
  scale: number
  looks: readonly { name: string; fps: number; frames: readonly string[]; letsThrough?: true }[]
  /** Round each frame, so that no line is cut off. A block has none: it fills its square, and joins the next. */
  room?: number
  /** What it is for in a game. */
  trait?: 'solid' | 'oneWayLedge'
  /** What bumps into things, where the whole of what is drawn would be too much: x, y, width, height in `box`. */
  body?: readonly [x: number, y: number, width: number, height: number]
}
export const HARBOUR: readonly PackPicture[] = [
  {
    name: 'Fisher',
    group: 'Characters',
    words: 'person man sailor fisherman hero player walk',
    box: [40, 40],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M8 34 L32 7" fill="none" stroke="#a06a3b" stroke-width="2.4"/><path d="M14 27 L15 35 L20 35 L20 27 Z" fill="#1f456e"/><path d="M15 35 L21 35 L22 38 L15 38 Z" fill="#7a4c26"/><path d="M20 27 L21 35 L26 35 L26 27 Z" fill="#1f456e"/><path d="M21 35 L27 35 L28 38 L21 38 Z" fill="#7a4c26"/><path d="M13 16 Q20 13 27 16 L28 30 Q20 33 12 30 Z" fill="#ffd34d"/><path d="M23 15 L28 30 Q25 32 23 31 Z" fill="#dd9f1f" stroke="none"/><path d="M13 17 L10 26 L13 27 L16 18 Z" fill="#dd9f1f"/><path d="M27 17 L30 12 L32 13 L29 19 Z" fill="#dd9f1f"/><circle cx="11" cy="27" r="2.2" fill="#f2b98a"/><circle cx="31" cy="13" r="2.2" fill="#f2b98a"/><path d="M14 10 Q20 21 26 10 Q20 14 14 10 Z" fill="#fffaf0"/><circle cx="20" cy="10" r="6" fill="#f2b98a"/><path d="M14 10 Q20 20 26 10 Q20 13.5 14 10 Z" fill="#fffaf0" stroke="none"/><circle cx="17.8" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="22.2" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M18 12.5 Q20 13.8 22 12.5" fill="none"/><path d="M14 6 Q20 1.5 26 6 Z" fill="#2e6da4"/><ellipse cx="20" cy="5.5" rx="11" ry="2.8" fill="#1f456e"/>',
        ],
      },
      {
        name: 'Walk',
        fps: 6,
        frames: [
          '<path d="M8 34 L32 7" fill="none" stroke="#a06a3b" stroke-width="2.4"/><path d="M14 27 L11 35 L16 35 L20 27 Z" fill="#1f456e"/><path d="M11 35 L17 35 L18 38 L11 38 Z" fill="#7a4c26"/><path d="M20 27 L25 33 L30 33 L26 27 Z" fill="#1f456e"/><path d="M25 33 L31 33 L32 36 L25 36 Z" fill="#7a4c26"/><path d="M13 16 Q20 13 27 16 L28 30 Q20 33 12 30 Z" fill="#ffd34d"/><path d="M23 15 L28 30 Q25 32 23 31 Z" fill="#dd9f1f" stroke="none"/><path d="M13 17 L10 26 L13 27 L16 18 Z" fill="#dd9f1f"/><path d="M27 17 L30 12 L32 13 L29 19 Z" fill="#dd9f1f"/><circle cx="11" cy="27" r="2.2" fill="#f2b98a"/><circle cx="31" cy="13" r="2.2" fill="#f2b98a"/><path d="M14 10 Q20 21 26 10 Q20 14 14 10 Z" fill="#fffaf0"/><circle cx="20" cy="10" r="6" fill="#f2b98a"/><path d="M14 10 Q20 20 26 10 Q20 13.5 14 10 Z" fill="#fffaf0" stroke="none"/><circle cx="17.8" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="22.2" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M18 12.5 Q20 13.8 22 12.5" fill="none"/><path d="M14 6 Q20 1.5 26 6 Z" fill="#2e6da4"/><ellipse cx="20" cy="5.5" rx="11" ry="2.8" fill="#1f456e"/>',
          '<path d="M8 33 L33 6" fill="none" stroke="#a06a3b" stroke-width="2.4"/><path d="M14 27 L15 35 L20 35 L20 27 Z" fill="#1f456e"/><path d="M15 35 L21 35 L22 38 L15 38 Z" fill="#7a4c26"/><path d="M20 27 L19 34 L24 34 L26 27 Z" fill="#1f456e"/><path d="M19 34 L25 34 L26 37 L19 37 Z" fill="#7a4c26"/><path d="M13 15 Q20 12 27 15 L28 29 Q20 32 12 29 Z" fill="#ffd34d"/><path d="M23 14 L28 29 Q25 31 23 30 Z" fill="#dd9f1f" stroke="none"/><path d="M13 16 L10 25 L13 26 L16 17 Z" fill="#dd9f1f"/><path d="M27 16 L31 11 L33 12 L29 18 Z" fill="#dd9f1f"/><circle cx="11" cy="26" r="2.2" fill="#f2b98a"/><circle cx="32" cy="12" r="2.2" fill="#f2b98a"/><path d="M14 9 Q20 20 26 9 Q20 13 14 9 Z" fill="#fffaf0"/><circle cx="20" cy="9" r="6" fill="#f2b98a"/><path d="M14 9 Q20 19 26 9 Q20 12.5 14 9 Z" fill="#fffaf0" stroke="none"/><circle cx="17.8" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="22.2" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M18 11.5 Q20 12.8 22 11.5" fill="none"/><path d="M14 5 Q20 0.5 26 5 Z" fill="#2e6da4"/><ellipse cx="20" cy="4.5" rx="11" ry="2.8" fill="#1f456e"/>',
          '<path d="M8 34 L31 7" fill="none" stroke="#a06a3b" stroke-width="2.4"/><path d="M14 27 L23 33 L28 33 L20 27 Z" fill="#1f456e"/><path d="M23 33 L29 33 L30 36 L23 36 Z" fill="#7a4c26"/><path d="M20 27 L11 35 L16 35 L26 27 Z" fill="#1f456e"/><path d="M11 35 L17 35 L18 38 L11 38 Z" fill="#7a4c26"/><path d="M13 16 Q20 13 27 16 L28 30 Q20 33 12 30 Z" fill="#ffd34d"/><path d="M23 15 L28 30 Q25 32 23 31 Z" fill="#dd9f1f" stroke="none"/><path d="M13 17 L10 26 L13 27 L16 18 Z" fill="#dd9f1f"/><path d="M27 17 L29 12 L31 13 L29 19 Z" fill="#dd9f1f"/><circle cx="11" cy="27" r="2.2" fill="#f2b98a"/><circle cx="30" cy="13" r="2.2" fill="#f2b98a"/><path d="M14 10 Q20 21 26 10 Q20 14 14 10 Z" fill="#fffaf0"/><circle cx="20" cy="10" r="6" fill="#f2b98a"/><path d="M14 10 Q20 20 26 10 Q20 13.5 14 10 Z" fill="#fffaf0" stroke="none"/><circle cx="17.8" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="22.2" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M18 12.5 Q20 13.8 22 12.5" fill="none"/><path d="M14 6 Q20 1.5 26 6 Z" fill="#2e6da4"/><ellipse cx="20" cy="5.5" rx="11" ry="2.8" fill="#1f456e"/>',
          '<path d="M8 33 L32 6" fill="none" stroke="#a06a3b" stroke-width="2.4"/><path d="M14 27 L19 34 L24 34 L20 27 Z" fill="#1f456e"/><path d="M19 34 L25 34 L26 37 L19 37 Z" fill="#7a4c26"/><path d="M20 27 L15 35 L20 35 L26 27 Z" fill="#1f456e"/><path d="M15 35 L21 35 L22 38 L15 38 Z" fill="#7a4c26"/><path d="M13 15 Q20 12 27 15 L28 29 Q20 32 12 29 Z" fill="#ffd34d"/><path d="M23 14 L28 29 Q25 31 23 30 Z" fill="#dd9f1f" stroke="none"/><path d="M13 16 L10 25 L13 26 L16 17 Z" fill="#dd9f1f"/><path d="M27 16 L30 11 L32 12 L29 18 Z" fill="#dd9f1f"/><circle cx="11" cy="26" r="2.2" fill="#f2b98a"/><circle cx="31" cy="12" r="2.2" fill="#f2b98a"/><path d="M14 9 Q20 20 26 9 Q20 13 14 9 Z" fill="#fffaf0"/><circle cx="20" cy="9" r="6" fill="#f2b98a"/><path d="M14 9 Q20 19 26 9 Q20 12.5 14 9 Z" fill="#fffaf0" stroke="none"/><circle cx="17.8" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="22.2" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M18 11.5 Q20 12.8 22 11.5" fill="none"/><path d="M14 5 Q20 0.5 26 5 Z" fill="#2e6da4"/><ellipse cx="20" cy="4.5" rx="11" ry="2.8" fill="#1f456e"/>',
        ],
      },
    ],
    body: [14, 6, 12, 32],
  },
  {
    name: 'Porter',
    group: 'Characters',
    words: 'person worker cart barrow delivery player walk',
    box: [48, 40],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M30 28 L47 26 L46 31 L31 33 Z" fill="#a06a3b"/><path d="M43 27 L46 31 L42 31 L42 27 Z" fill="#7a4c26" stroke="none"/><path d="M35 18 L45 18 L45 26 L35 26 Z" fill="#e8d3a0"/><path d="M35 22 H45" fill="none"/><circle cx="36" cy="33" r="6" fill="#f7ead0"/><path d="M36 33 L41.0 33.0" fill="none"/><path d="M36 33 L36.0 38.0" fill="none"/><path d="M36 33 L31.0 33.0" fill="none"/><path d="M36 33 L36.0 28.0" fill="none"/><circle cx="36" cy="33" r="1.5" fill="#7a4c26"/><path d="M27 20 L34 28" fill="none" stroke="#a06a3b" stroke-width="2.6"/><path d="M12 27 L13 35 L18 35 L18 27 Z" fill="#2e6da4"/><path d="M13 35 L19 35 L20 38 L13 38 Z" fill="#7a4c26"/><path d="M18 27 L19 35 L24 35 L24 27 Z" fill="#2e6da4"/><path d="M19 35 L25 35 L26 38 L19 38 Z" fill="#7a4c26"/><path d="M12 15 Q18 12 24 15 L25 27 Q18 30 11 27 Z" fill="#3fa7a0"/><path d="M21 14 L25 27 Q22 29 20 28 Z" fill="#237a7c" stroke="none"/><path d="M12 16 L9 25 L12 26 L15 18 Z" fill="#237a7c"/><path d="M24 16 L30 21 L32 19 L27 14 Z" fill="#237a7c"/><circle cx="10" cy="26" r="2.2" fill="#f2b98a"/><circle cx="31" cy="20" r="2.2" fill="#f2b98a"/><circle cx="18" cy="9" r="6" fill="#f2b98a"/><path d="M12 8 Q18 0 24 8 Z" fill="#ef6a4a"/><path d="M11 8 Q18 10 25 8 L25 6.5 Q18 8 11 6.5 Z" fill="#c4452c"/><circle cx="15.8" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="20.2" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M16 12.5 Q18 14 20 12.5" fill="none"/>',
        ],
      },
      {
        name: 'Walk',
        fps: 6,
        frames: [
          '<path d="M30 28 L47 26 L46 31 L31 33 Z" fill="#a06a3b"/><path d="M43 27 L46 31 L42 31 L42 27 Z" fill="#7a4c26" stroke="none"/><path d="M35 18 L45 18 L45 26 L35 26 Z" fill="#e8d3a0"/><path d="M35 22 H45" fill="none"/><circle cx="36" cy="33" r="6" fill="#f7ead0"/><path d="M36 33 L39.5 36.5" fill="none"/><path d="M36 33 L32.5 36.5" fill="none"/><path d="M36 33 L32.5 29.5" fill="none"/><path d="M36 33 L39.5 29.5" fill="none"/><circle cx="36" cy="33" r="1.5" fill="#7a4c26"/><path d="M27 20 L34 28" fill="none" stroke="#a06a3b" stroke-width="2.6"/><path d="M12 27 L10 35 L15 35 L18 27 Z" fill="#2e6da4"/><path d="M10 35 L16 35 L17 38 L10 38 Z" fill="#7a4c26"/><path d="M18 27 L24 33 L29 33 L24 27 Z" fill="#2e6da4"/><path d="M24 33 L30 33 L31 36 L24 36 Z" fill="#7a4c26"/><path d="M12 15 Q18 12 24 15 L25 27 Q18 30 11 27 Z" fill="#3fa7a0"/><path d="M21 14 L25 27 Q22 29 20 28 Z" fill="#237a7c" stroke="none"/><path d="M12 16 L9 25 L12 26 L15 18 Z" fill="#237a7c"/><path d="M24 16 L30 21 L32 19 L27 14 Z" fill="#237a7c"/><circle cx="10" cy="26" r="2.2" fill="#f2b98a"/><circle cx="31" cy="20" r="2.2" fill="#f2b98a"/><circle cx="18" cy="9" r="6" fill="#f2b98a"/><path d="M12 8 Q18 0 24 8 Z" fill="#ef6a4a"/><path d="M11 8 Q18 10 25 8 L25 6.5 Q18 8 11 6.5 Z" fill="#c4452c"/><circle cx="15.8" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="20.2" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M16 12.5 Q18 14 20 12.5" fill="none"/>',
          '<path d="M30 28 L47 26 L46 31 L31 33 Z" fill="#a06a3b"/><path d="M43 27 L46 31 L42 31 L42 27 Z" fill="#7a4c26" stroke="none"/><path d="M35 18 L45 18 L45 26 L35 26 Z" fill="#e8d3a0"/><path d="M35 22 H45" fill="none"/><circle cx="36" cy="33" r="6" fill="#f7ead0"/><path d="M36 33 L36.0 38.0" fill="none"/><path d="M36 33 L31.0 33.0" fill="none"/><path d="M36 33 L36.0 28.0" fill="none"/><path d="M36 33 L41.0 33.0" fill="none"/><circle cx="36" cy="33" r="1.5" fill="#7a4c26"/><path d="M27 20 L34 28" fill="none" stroke="#a06a3b" stroke-width="2.6"/><path d="M12 27 L14 35 L19 35 L18 27 Z" fill="#2e6da4"/><path d="M14 35 L20 35 L21 38 L14 38 Z" fill="#7a4c26"/><path d="M18 27 L18 34 L23 34 L24 27 Z" fill="#2e6da4"/><path d="M18 34 L24 34 L25 37 L18 37 Z" fill="#7a4c26"/><path d="M12 14 Q18 11 24 14 L25 26 Q18 29 11 26 Z" fill="#3fa7a0"/><path d="M21 13 L25 26 Q22 28 20 27 Z" fill="#237a7c" stroke="none"/><path d="M12 15 L9 24 L12 25 L15 17 Z" fill="#237a7c"/><path d="M24 15 L30 20 L32 18 L27 13 Z" fill="#237a7c"/><circle cx="10" cy="25" r="2.2" fill="#f2b98a"/><circle cx="31" cy="19" r="2.2" fill="#f2b98a"/><circle cx="18" cy="8" r="6" fill="#f2b98a"/><path d="M12 7 Q18 -1 24 7 Z" fill="#ef6a4a"/><path d="M11 7 Q18 9 25 7 L25 5.5 Q18 7 11 5.5 Z" fill="#c4452c"/><circle cx="15.8" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="20.2" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M16 11.5 Q18 13 20 11.5" fill="none"/>',
          '<path d="M30 28 L47 26 L46 31 L31 33 Z" fill="#a06a3b"/><path d="M43 27 L46 31 L42 31 L42 27 Z" fill="#7a4c26" stroke="none"/><path d="M35 18 L45 18 L45 26 L35 26 Z" fill="#e8d3a0"/><path d="M35 22 H45" fill="none"/><circle cx="36" cy="33" r="6" fill="#f7ead0"/><path d="M36 33 L32.5 36.5" fill="none"/><path d="M36 33 L32.5 29.5" fill="none"/><path d="M36 33 L39.5 29.5" fill="none"/><path d="M36 33 L39.5 36.5" fill="none"/><circle cx="36" cy="33" r="1.5" fill="#7a4c26"/><path d="M27 20 L34 28" fill="none" stroke="#a06a3b" stroke-width="2.6"/><path d="M12 27 L22 33 L27 33 L18 27 Z" fill="#2e6da4"/><path d="M22 33 L28 33 L29 36 L22 36 Z" fill="#7a4c26"/><path d="M18 27 L8 35 L13 35 L24 27 Z" fill="#2e6da4"/><path d="M8 35 L14 35 L15 38 L8 38 Z" fill="#7a4c26"/><path d="M12 15 Q18 12 24 15 L25 27 Q18 30 11 27 Z" fill="#3fa7a0"/><path d="M21 14 L25 27 Q22 29 20 28 Z" fill="#237a7c" stroke="none"/><path d="M12 16 L9 25 L12 26 L15 18 Z" fill="#237a7c"/><path d="M24 16 L30 21 L32 19 L27 14 Z" fill="#237a7c"/><circle cx="10" cy="26" r="2.2" fill="#f2b98a"/><circle cx="31" cy="20" r="2.2" fill="#f2b98a"/><circle cx="18" cy="9" r="6" fill="#f2b98a"/><path d="M12 8 Q18 0 24 8 Z" fill="#ef6a4a"/><path d="M11 8 Q18 10 25 8 L25 6.5 Q18 8 11 6.5 Z" fill="#c4452c"/><circle cx="15.8" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="20.2" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M16 12.5 Q18 14 20 12.5" fill="none"/>',
          '<path d="M30 28 L47 26 L46 31 L31 33 Z" fill="#a06a3b"/><path d="M43 27 L46 31 L42 31 L42 27 Z" fill="#7a4c26" stroke="none"/><path d="M35 18 L45 18 L45 26 L35 26 Z" fill="#e8d3a0"/><path d="M35 22 H45" fill="none"/><circle cx="36" cy="33" r="6" fill="#f7ead0"/><path d="M36 33 L31.0 33.0" fill="none"/><path d="M36 33 L36.0 28.0" fill="none"/><path d="M36 33 L41.0 33.0" fill="none"/><path d="M36 33 L36.0 38.0" fill="none"/><circle cx="36" cy="33" r="1.5" fill="#7a4c26"/><path d="M27 20 L34 28" fill="none" stroke="#a06a3b" stroke-width="2.6"/><path d="M12 27 L18 34 L23 34 L18 27 Z" fill="#2e6da4"/><path d="M18 34 L24 34 L25 37 L18 37 Z" fill="#7a4c26"/><path d="M18 27 L14 35 L19 35 L24 27 Z" fill="#2e6da4"/><path d="M14 35 L20 35 L21 38 L14 38 Z" fill="#7a4c26"/><path d="M12 14 Q18 11 24 14 L25 26 Q18 29 11 26 Z" fill="#3fa7a0"/><path d="M21 13 L25 26 Q22 28 20 27 Z" fill="#237a7c" stroke="none"/><path d="M12 15 L9 24 L12 25 L15 17 Z" fill="#237a7c"/><path d="M24 15 L30 20 L32 18 L27 13 Z" fill="#237a7c"/><circle cx="10" cy="25" r="2.2" fill="#f2b98a"/><circle cx="31" cy="19" r="2.2" fill="#f2b98a"/><circle cx="18" cy="8" r="6" fill="#f2b98a"/><path d="M12 7 Q18 -1 24 7 Z" fill="#ef6a4a"/><path d="M11 7 Q18 9 25 7 L25 5.5 Q18 7 11 5.5 Z" fill="#c4452c"/><circle cx="15.8" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="20.2" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M16 11.5 Q18 13 20 11.5" fill="none"/>',
        ],
      },
    ],
    body: [11, 6, 14, 32],
  },
  {
    name: 'Cat',
    group: 'Characters',
    words: 'animal pet kitten fox walk',
    box: [38, 30],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M26 20 Q34 16 34 9 Q28 15 26 22 Z" fill="#ef6a4a"/><ellipse cx="19" cy="21" rx="10" ry="7" fill="#ef6a4a"/><path d="M22 23 Q27 25 26 27 Q22 27 20 26 Z" fill="#c4452c" stroke="none"/><ellipse cx="19" cy="24" rx="5" ry="3.5" fill="#f7ead0"/><path d="M14 24 L12 29 L17 29 L17 24 Z" fill="#ef6a4a"/><path d="M21 24 L21 29 L26 29 L24 24 Z" fill="#ef6a4a"/><path d="M11 6 L13 0 L18 5 Z" fill="#ef6a4a"/><path d="M20 5 L25 0 L27 6 Z" fill="#ef6a4a"/><path d="M12.5 4.5 L13.5 1.5 L16 4 Z" fill="#f49ac1" stroke="none"/><path d="M22 4 L24.5 1.5 L25.5 4.5 Z" fill="#f49ac1" stroke="none"/><circle cx="19" cy="10" r="6.5" fill="#ef6a4a"/><circle cx="16.5" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="21.5" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M18 12 L20 12 L19 13.5 Z" fill="#d96a9a"/><path d="M13 12 L9 11 M13 13 L9.5 14 M25 12 L29 11 M25 13 L28.5 14" fill="none"/>',
        ],
      },
      {
        name: 'Walk',
        fps: 6,
        frames: [
          '<path d="M26 20 Q34 16 36 6 Q28 15 26 22 Z" fill="#ef6a4a"/><ellipse cx="19" cy="21" rx="10" ry="7" fill="#ef6a4a"/><path d="M22 23 Q27 25 26 27 Q22 27 20 26 Z" fill="#c4452c" stroke="none"/><ellipse cx="19" cy="24" rx="5" ry="3.5" fill="#f7ead0"/><path d="M13 24 L10 29 L15 29 L17 24 Z" fill="#ef6a4a"/><path d="M22 24 L24 27 L29 27 L25 24 Z" fill="#ef6a4a"/><path d="M11 6 L13 0 L18 5 Z" fill="#ef6a4a"/><path d="M20 5 L25 0 L27 6 Z" fill="#ef6a4a"/><path d="M12.5 4.5 L13.5 1.5 L16 4 Z" fill="#f49ac1" stroke="none"/><path d="M22 4 L24.5 1.5 L25.5 4.5 Z" fill="#f49ac1" stroke="none"/><circle cx="19" cy="10" r="6.5" fill="#ef6a4a"/><circle cx="16.5" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="21.5" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M18 12 L20 12 L19 13.5 Z" fill="#d96a9a"/><path d="M13 12 L9 11 M13 13 L9.5 14 M25 12 L29 11 M25 13 L28.5 14" fill="none"/>',
          '<path d="M26 20 Q34 16 33 8 Q28 15 26 22 Z" fill="#ef6a4a"/><ellipse cx="19" cy="20" rx="10" ry="7" fill="#ef6a4a"/><path d="M22 22 Q27 24 26 26 Q22 26 20 25 Z" fill="#c4452c" stroke="none"/><ellipse cx="19" cy="23" rx="5" ry="3.5" fill="#f7ead0"/><path d="M14 23 L12 29 L17 29 L17 23 Z" fill="#ef6a4a"/><path d="M21 23 L21 29 L26 29 L24 23 Z" fill="#ef6a4a"/><path d="M11 6 L13 0 L18 5 Z" fill="#ef6a4a"/><path d="M20 5 L25 0 L27 6 Z" fill="#ef6a4a"/><path d="M12.5 4.5 L13.5 1.5 L16 4 Z" fill="#f49ac1" stroke="none"/><path d="M22 4 L24.5 1.5 L25.5 4.5 Z" fill="#f49ac1" stroke="none"/><circle cx="19" cy="9" r="6.5" fill="#ef6a4a"/><circle cx="16.5" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="21.5" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M18 11 L20 11 L19 12.5 Z" fill="#d96a9a"/><path d="M13 11 L9 10 M13 12 L9.5 13 M25 11 L29 10 M25 12 L28.5 13" fill="none"/>',
          '<path d="M26 20 Q34 16 30 10 Q28 15 26 22 Z" fill="#ef6a4a"/><ellipse cx="19" cy="21" rx="10" ry="7" fill="#ef6a4a"/><path d="M22 23 Q27 25 26 27 Q22 27 20 26 Z" fill="#c4452c" stroke="none"/><ellipse cx="19" cy="24" rx="5" ry="3.5" fill="#f7ead0"/><path d="M13 24 L11 27 L16 27 L17 24 Z" fill="#ef6a4a"/><path d="M22 24 L23 29 L28 29 L25 24 Z" fill="#ef6a4a"/><path d="M11 6 L13 0 L18 5 Z" fill="#ef6a4a"/><path d="M20 5 L25 0 L27 6 Z" fill="#ef6a4a"/><path d="M12.5 4.5 L13.5 1.5 L16 4 Z" fill="#f49ac1" stroke="none"/><path d="M22 4 L24.5 1.5 L25.5 4.5 Z" fill="#f49ac1" stroke="none"/><circle cx="19" cy="10" r="6.5" fill="#ef6a4a"/><circle cx="16.5" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="21.5" cy="9.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M18 12 L20 12 L19 13.5 Z" fill="#d96a9a"/><path d="M13 12 L9 11 M13 13 L9.5 14 M25 12 L29 11 M25 13 L28.5 14" fill="none"/>',
          '<path d="M26 20 Q34 16 35 5 Q28 15 26 22 Z" fill="#ef6a4a"/><ellipse cx="19" cy="20" rx="10" ry="7" fill="#ef6a4a"/><path d="M22 22 Q27 24 26 26 Q22 26 20 25 Z" fill="#c4452c" stroke="none"/><ellipse cx="19" cy="23" rx="5" ry="3.5" fill="#f7ead0"/><path d="M16 23 L14 29 L19 29 L19 23 Z" fill="#ef6a4a"/><path d="M19 23 L19 29 L24 29 L22 23 Z" fill="#ef6a4a"/><path d="M11 6 L13 0 L18 5 Z" fill="#ef6a4a"/><path d="M20 5 L25 0 L27 6 Z" fill="#ef6a4a"/><path d="M12.5 4.5 L13.5 1.5 L16 4 Z" fill="#f49ac1" stroke="none"/><path d="M22 4 L24.5 1.5 L25.5 4.5 Z" fill="#f49ac1" stroke="none"/><circle cx="19" cy="9" r="6.5" fill="#ef6a4a"/><circle cx="16.5" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><circle cx="21.5" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M18 11 L20 11 L19 12.5 Z" fill="#d96a9a"/><path d="M13 11 L9 10 M13 12 L9.5 13 M25 11 L29 10 M25 12 L28.5 13" fill="none"/>',
        ],
      },
    ],
    body: [12, 9, 14, 19],
  },
  {
    name: 'Gull',
    group: 'Characters',
    words: 'animal bird seagull walk',
    box: [36, 30],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M10 14 Q3 15 4 21 Q9 21 11 17 Z" fill="#b8b0a4"/><path d="M26 14 Q33 15 32 21 Q27 21 25 17 Z" fill="#b8b0a4"/><path d="M15 23 L14 28 M14 28 l-3 1 M14 28 l3 1" fill="none" stroke="#ef6a4a"/><path d="M21 23 L22 28 M22 28 l-3 1 M22 28 l3 1" fill="none" stroke="#ef6a4a"/><ellipse cx="18" cy="17" rx="10" ry="7" fill="#fffaf0"/><path d="M21 19 Q26 21 26 23 Q21 23 18 22 Z" fill="#b8b0a4" stroke="none"/><circle cx="18" cy="9" r="5.5" fill="#fffaf0"/><path d="M23 9 L29 11 L23 13 Z" fill="#ffd34d"/><circle cx="19.5" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M12 21 L18 26 L24 21 Z" fill="#b8b0a4"/>',
        ],
      },
      {
        name: 'Walk',
        fps: 6,
        frames: [
          '<path d="M10 13 Q3 7 4 2 Q11 4 12 12 Z" fill="#b8b0a4"/><path d="M26 13 Q33 7 32 2 Q25 4 24 12 Z" fill="#b8b0a4"/><path d="M15 23 L12 28 M12 28 l-3 1 M12 28 l3 1" fill="none" stroke="#ef6a4a"/><path d="M21 23 L24 26 M24 26 l-3 1 M24 26 l3 1" fill="none" stroke="#ef6a4a"/><ellipse cx="18" cy="16" rx="10" ry="7" fill="#fffaf0"/><path d="M21 18 Q26 20 26 22 Q21 22 18 21 Z" fill="#b8b0a4" stroke="none"/><circle cx="18" cy="8" r="5.5" fill="#fffaf0"/><path d="M23 8 L29 10 L23 12 Z" fill="#ffd34d"/><circle cx="19.5" cy="7.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M12 20 L18 25 L24 20 Z" fill="#b8b0a4"/>',
          '<path d="M10 14 Q3 15 4 21 Q9 21 11 17 Z" fill="#b8b0a4"/><path d="M26 14 Q33 15 32 21 Q27 21 25 17 Z" fill="#b8b0a4"/><path d="M15 23 L15 28 M15 28 l-3 1 M15 28 l3 1" fill="none" stroke="#ef6a4a"/><path d="M21 23 L21 28 M21 28 l-3 1 M21 28 l3 1" fill="none" stroke="#ef6a4a"/><ellipse cx="18" cy="17" rx="10" ry="7" fill="#fffaf0"/><path d="M21 19 Q26 21 26 23 Q21 23 18 22 Z" fill="#b8b0a4" stroke="none"/><circle cx="18" cy="9" r="5.5" fill="#fffaf0"/><path d="M23 9 L29 11 L23 13 Z" fill="#ffd34d"/><circle cx="19.5" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M12 21 L18 26 L24 21 Z" fill="#b8b0a4"/>',
          '<path d="M10 13 Q3 7 4 2 Q11 4 12 12 Z" fill="#b8b0a4"/><path d="M26 13 Q33 7 32 2 Q25 4 24 12 Z" fill="#b8b0a4"/><path d="M15 23 L24 28 M24 28 l-3 1 M24 28 l3 1" fill="none" stroke="#ef6a4a"/><path d="M21 23 L12 26 M12 26 l-3 1 M12 26 l3 1" fill="none" stroke="#ef6a4a"/><ellipse cx="18" cy="16" rx="10" ry="7" fill="#fffaf0"/><path d="M21 18 Q26 20 26 22 Q21 22 18 21 Z" fill="#b8b0a4" stroke="none"/><circle cx="18" cy="8" r="5.5" fill="#fffaf0"/><path d="M23 8 L29 10 L23 12 Z" fill="#ffd34d"/><circle cx="19.5" cy="7.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M12 20 L18 25 L24 20 Z" fill="#b8b0a4"/>',
          '<path d="M10 14 Q3 15 4 21 Q9 21 11 17 Z" fill="#b8b0a4"/><path d="M26 14 Q33 15 32 21 Q27 21 25 17 Z" fill="#b8b0a4"/><path d="M15 23 L21 28 M21 28 l-3 1 M21 28 l3 1" fill="none" stroke="#ef6a4a"/><path d="M21 23 L15 28 M15 28 l-3 1 M15 28 l3 1" fill="none" stroke="#ef6a4a"/><ellipse cx="18" cy="17" rx="10" ry="7" fill="#fffaf0"/><path d="M21 19 Q26 21 26 23 Q21 23 18 22 Z" fill="#b8b0a4" stroke="none"/><circle cx="18" cy="9" r="5.5" fill="#fffaf0"/><path d="M23 9 L29 11 L23 13 Z" fill="#ffd34d"/><circle cx="19.5" cy="8.5" r="1.2" fill="#2a1a22" stroke="none"/><path d="M12 21 L18 26 L24 21 Z" fill="#b8b0a4"/>',
        ],
      },
    ],
    body: [12, 8, 12, 20],
  },
  {
    name: 'Fish',
    group: 'Characters',
    words: 'animal sea swim',
    box: [36, 24],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<ellipse cx="15" cy="12" rx="11" ry="6" fill="#3fa7a0"/><path d="M25 12 L31 6 L30 12 L31 18 Z" fill="#237a7c"/><path d="M8 8 Q12 4 16 8 Q12 12 8 8 Z" fill="#237a7c"/><circle cx="8" cy="11" r="2.6" fill="#fffaf0"/><circle cx="8.7" cy="10.7" r="1.3" fill="#2a1a22" stroke="none"/><circle cx="8.2" cy="10.2" r="0.5" fill="#fffaf0" stroke="none"/><path d="M15 17 Q20 20 25 17 Q20 18 15 17 Z" fill="#237a7c" stroke="none"/><path d="M20 7 q2 5 0 10" fill="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Coin',
    group: 'To collect',
    words: 'money gold treasure points',
    box: [24, 24],
    scale: 1.25,
    looks: [
      {
        name: 'Usual',
        fps: 6,
        frames: [
          '<circle cx="12" cy="12" r="10" fill="#ffd34d"/><circle cx="12" cy="12" r="7" fill="none" stroke="#dd9f1f" stroke-width="1.4"/><path d="M12 7 L13.5 10.5 L17.5 11 L14.5 13.5 L15.5 17.5 L12 15.5 L8.5 17.5 L9.5 13.5 L6.5 11 L10.5 10.5 Z" fill="#dd9f1f" stroke="none"/>',
          '<ellipse cx="12" cy="12" rx="6" ry="10" fill="#ffd34d"/><ellipse cx="12" cy="12" rx="3.5" ry="7" fill="none" stroke="#dd9f1f" stroke-width="1.4"/>',
          '<ellipse cx="12" cy="12" rx="2" ry="10" fill="#dd9f1f"/>',
          '<ellipse cx="12" cy="12" rx="6" ry="10" fill="#ffd34d"/><ellipse cx="13.5" cy="12" rx="2.5" ry="7" fill="#dd9f1f" stroke="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Heart',
    group: 'To collect',
    words: 'life lives love health',
    box: [24, 22],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M12 20 Q2 13 3 7 Q4 2 9 3 Q12 4 12 7 Q12 4 15 3 Q20 2 21 7 Q22 13 12 20 Z" fill="#f49ac1"/><path d="M12 20 Q18 15 20 8 Q18 12 15 14 Q13 16 12 20 Z" fill="#d96a9a" stroke="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Apple',
    group: 'To collect',
    words: 'food fruit eat',
    box: [24, 26],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M12 8 Q6 3 4 9 Q3 18 9 22 Q12 24 12 22 Q12 24 15 22 Q21 18 20 9 Q18 3 12 8 Z" fill="#ef6a4a"/><path d="M15 9 Q20 11 19 17 Q18 21 15 22 Q17 17 15 9 Z" fill="#c4452c" stroke="none"/><path d="M12 8 Q12 4 15 2" fill="none" stroke="#7a4c26" stroke-width="2"/><path d="M15 3 Q20 1 21 4 Q17 7 15 3 Z" fill="#5da35a"/>',
        ],
      },
    ],
  },
  {
    name: 'Shell',
    group: 'To collect',
    words: 'sea beach',
    box: [28, 26],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M4 22 Q4 7 14 3 Q24 7 24 22 Q14 25 4 22 Z" fill="#f49ac1"/><path d="M14 21 L14 4 M14 21 L8 6 M14 21 L20 6 M14 21 L5 15 M14 21 L23 15" fill="none"/><path d="M20 21 Q24 12 24 22 Q20 23 19 21 Z" fill="#d96a9a" stroke="none"/><path d="M4 22 Q14 25 24 22 L24 24 Q14 27 4 24 Z" fill="#d96a9a"/>',
        ],
      },
    ],
  },
  {
    name: 'Letter',
    group: 'To collect',
    words: 'mail post envelope message',
    box: [30, 22],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M3 4 L27 4 L27 18 L3 18 Z" fill="#f7ead0"/><path d="M27 4 L27 18 L15 12 Z" fill="#d9c08f" stroke="none"/><path d="M3 4 L15 12 L27 4" fill="none"/><path d="M3 18 L15 12 L27 18" fill="none" stroke="#d9c08f" stroke-width="1.2"/><circle cx="15" cy="13" r="2.6" fill="#ef6a4a"/>',
        ],
      },
    ],
  },
  {
    name: 'Bottle',
    group: 'To collect',
    words: 'drink potion message',
    box: [22, 32],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M9 3 L13 3 L13 9 Q17 12 17 17 L17 27 Q11 30 5 27 L5 17 Q5 12 9 9 Z" fill="#3fa7a0"/><path d="M12 9 Q16 12 16 17 L16 27 Q14 28.5 12 28.5 Z" fill="#237a7c" stroke="none"/><path d="M9 3 L13 3 L13 6 L9 6 Z" fill="#c4a15e"/><path d="M7 18 L15 18 L15 24 L7 24 Z" fill="#f7ead0"/><path d="M9 21 H13" fill="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Lantern',
    group: 'To collect',
    words: 'light lamp fire',
    box: [24, 32],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M9 4 Q12 0 15 4" fill="none"/><path d="M7 6 L17 6 L18 9 L6 9 Z" fill="#2e6da4"/><path d="M6 9 L18 9 L18 25 L6 25 Z" fill="#f7ead0"/><path d="M14 9 L18 9 L18 25 L14 25 Z" fill="#d9c08f" stroke="none"/><path d="M12 21 Q9 17 10 12.5 Q11 10.5 12 8.5 Q13 10.5 14 12.5 Q15 17 12 21 Z" fill="#ffd34d"/><path d="M12 19 Q10.8 16.8 12 13.8 Q13.2 16.8 12 19 Z" fill="#ef6a4a" stroke="none"/><path d="M8 9 V25 M16 9 V25" fill="none"/><path d="M5 25 L19 25 L18 29 L6 29 Z" fill="#1f456e"/><path d="M8 6 L16 6 L16 8 L8 8 Z" fill="#1f456e" stroke="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Bell',
    group: 'To collect',
    words: 'ring gold',
    box: [26, 28],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<circle cx="13" cy="3.5" r="2.2" fill="#877d71"/><path d="M13 5 L13 8 M10 8 Q13 5 16 8" fill="none" stroke-width="3.2"/><path d="M13 5 L13 8 M10 8 Q13 5 16 8" fill="none" stroke="#877d71" stroke-width="1.7"/><path d="M6 22 Q6 10 13 8 Q20 10 20 22 Q13 24 6 22 Z" fill="#ffd34d"/><path d="M15 9 Q20 11 20 22 Q17 23 15 22 Q16 15 15 9 Z" fill="#dd9f1f" stroke="none"/><path d="M6.5 15 H19.5" fill="none" stroke="#dd9f1f" stroke-width="1.6"/><path d="M4 22 Q13 25 22 22 L22 25 Q13 28 4 25 Z" fill="#dd9f1f"/><circle cx="13" cy="26" r="1.7" fill="#877d71"/>',
        ],
      },
    ],
  },
  {
    name: 'Boot',
    group: 'To collect',
    words: 'shoe wellington',
    box: [30, 26],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M8 3 L14 3 L14 16 Q14 18 16 19 L24 21 Q26 22 26 24 L26 25 L6 25 L6 22 Q6 20 8 20 L8 3 Z" fill="#2e6da4"/><path d="M20 18 Q26 20 26 24 L26 25 L16 25 Q18 21 20 18 Z" fill="#1f456e" stroke="none"/><path d="M6 22 H26 V25 H6 Z" fill="#7a4c26"/><path d="M8 6 H14 M8 9 H14 M8 12 H14" fill="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Bucket',
    group: 'To collect',
    words: 'pail water',
    box: [28, 28],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M6 10 L22 10 L20 25 Q14 27 8 25 Z" fill="#2e6da4"/><path d="M17 10 L20 25 Q18 26 16 26 L15 10 Z" fill="#1f456e" stroke="none"/><path d="M6 14 H22" fill="none"/><path d="M8 10 Q14 2 20 10" fill="none" stroke-width="3.6"/><path d="M8 10 Q14 2 20 10" fill="none" stroke="#877d71" stroke-width="2"/><path d="M6 10 H22 V12.5 H6 Z" fill="#7a4c26"/>',
        ],
      },
    ],
  },
  {
    name: 'Rope',
    group: 'To collect',
    words: 'coil line',
    box: [30, 28],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<ellipse cx="14" cy="13" rx="11" ry="9" fill="#e8d3a0"/><ellipse cx="14" cy="13" rx="7.5" ry="6" fill="#e8d3a0"/><ellipse cx="14" cy="13" rx="4" ry="3.2" fill="#c4a15e" stroke="none"/><ellipse cx="14" cy="13" rx="4" ry="3.2" fill="#e8d3a0"/><path d="M24 18 Q29 20 27 25 Q26 27 24 26" fill="none" stroke-width="5"/><path d="M24 18 Q29 20 27 25 Q26 27 24 26" fill="none" stroke="#e8d3a0" stroke-width="3.2"/><circle cx="24" cy="18" r="1.6" fill="#c4a15e"/>',
        ],
      },
    ],
  },
  {
    name: 'Door',
    group: 'In the way',
    words: 'open shut gate exit enter house',
    box: [28, 36],
    scale: 2,
    trait: 'solid',
    looks: [
      {
        name: 'Shut',
        fps: 8,
        frames: [
          '<path d="M4 34 L4 2 L24 2 L24 34 Z" fill="#7a4c26"/><path d="M7 34 L7 5 L21 5 L21 34 Z" fill="#a06a3b"/><path d="M18 5 L21 5 L21 34 L18 34 Z" fill="#7a4c26" stroke="none"/><path d="M10 8 L18 8 L18 17 L10 17 Z" fill="#a06a3b"/><path d="M10 20 L18 20 L18 31 L10 31 Z" fill="#a06a3b"/><path d="M15 8 L18 8 L18 17 L15 17 Z M15 20 L18 20 L18 31 L15 31 Z" fill="#7a4c26" stroke="none"/><circle cx="19" cy="19" r="1.6" fill="#ffd34d"/><path d="M2 34 L26 34 L26 36 L2 36 Z" fill="#b8b0a4"/>',
        ],
      },
      {
        name: 'Open',
        letsThrough: true,
        fps: 8,
        frames: [
          '<path d="M4 34 L4 2 L24 2 L24 34 Z" fill="#1f456e"/><path d="M7 34 L7 5 L21 5 L21 34 Z" fill="#2e6da4"/><path d="M18 5 L21 5 L21 34 L18 34 Z" fill="#1f456e" stroke="none"/><path d="M7 5 L14 8 L14 31 L7 34 Z" fill="#a06a3b"/><path d="M11 8 L14 9 L14 30 L11 31 Z" fill="#7a4c26" stroke="none"/><circle cx="12.5" cy="19" r="1.6" fill="#ffd34d"/><path d="M2 34 L26 34 L26 36 L2 36 Z" fill="#b8b0a4"/>',
        ],
      },
    ],
  },
  {
    name: 'Chest',
    group: 'In the way',
    words: 'open shut treasure box gold',
    box: [34, 28],
    scale: 1.5,
    trait: 'solid',
    looks: [
      {
        name: 'Shut',
        fps: 8,
        frames: [
          '<path d="M5 14 Q5 5 17 5 Q29 5 29 14 Z" fill="#a06a3b"/><path d="M22 5.5 Q29 6 29 14 L24 14 Q25 8 22 5.5 Z" fill="#7a4c26" stroke="none"/><path d="M5 14 L29 14 L29 24 L5 24 Z" fill="#a06a3b"/><path d="M24 14 L29 14 L29 24 L24 24 Z" fill="#7a4c26" stroke="none"/><path d="M5 14 L29 14 M5 24 L29 24" fill="none"/><path d="M9 5 L9 24 M25 5 L25 24" fill="none" stroke="#877d71" stroke-width="2.6"/><path d="M15 14 L19 14 L19 18 L15 18 Z" fill="#ffd34d"/><circle cx="17" cy="16" r="1" fill="#2a1a22" stroke="none"/>',
        ],
      },
      {
        name: 'Open',
        fps: 8,
        frames: [
          '<path d="M6 12 L30 12 L28 3 L8 3 Z" fill="#a06a3b"/><path d="M24 3 L28 3 L30 12 L25 12 Q26 7 24 3 Z" fill="#7a4c26" stroke="none"/><path d="M5 12 L29 12 L29 18 L5 18 Z" fill="#1f456e"/><circle cx="11" cy="15" r="2.2" fill="#ffd34d"/><circle cx="17" cy="14.5" r="2.2" fill="#ffd34d"/><circle cx="23" cy="15" r="2.2" fill="#ffd34d"/><path d="M5 18 L29 18 L29 25 L5 25 Z" fill="#a06a3b"/><path d="M24 18 L29 18 L29 25 L24 25 Z" fill="#7a4c26" stroke="none"/><path d="M9 18 L9 25 M25 18 L25 25" fill="none" stroke="#877d71" stroke-width="2.2"/><path d="M5 25 L29 25 L29 27 L5 27 Z" fill="#7a4c26"/>',
        ],
      },
    ],
  },
  {
    name: 'Barrel',
    group: 'In the way',
    words: 'cask wood',
    box: [28, 36],
    scale: 1.5,
    trait: 'solid',
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M7 4 Q4 18 7 32 L21 32 Q24 18 21 4 Z" fill="#a06a3b"/><path d="M16 4 L21 4 Q24 18 21 32 L15 32 Q18 18 16 4 Z" fill="#7a4c26" stroke="none"/><path d="M7 12 H21 M7 24 H21" fill="none" stroke="#2a1a22" stroke-width="2.4"/><path d="M7 4 H21 V7 H7 Z" fill="#7a4c26" stroke="none"/><path d="M12 4 V32" fill="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Bench',
    group: 'In the way',
    words: 'seat sit chair',
    box: [48, 32],
    scale: 1.5,
    trait: 'solid',
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M12 18 L12 27 L15 27 L15 18 M33 17 L33 26 L36 26 L36 17" fill="#7a4c26"/><path d="M8 8 L8 22 L11 22 L11 8 M37 7 L37 21 L40 21 L40 7" fill="#a06a3b"/><path d="M6 5 L42 3 L42 8 L6 10 Z" fill="#a06a3b"/><path d="M37 3.5 L42 3 L42 8 L37 8.5 Z" fill="#7a4c26" stroke="none"/><path d="M6 12 L42 10 L42 15 L6 17 Z" fill="#a06a3b"/><path d="M37 10.5 L42 10 L42 15 L37 15.5 Z" fill="#7a4c26" stroke="none"/><path d="M4 20 L44 18 L44 23 L4 25 Z" fill="#a06a3b"/><path d="M36 18.5 L44 18 L44 23 L36 23.5 Z" fill="#7a4c26" stroke="none"/><path d="M8 25 L8 31 L12 31 L12 24 M34 23 L34 29 L38 29 L38 22" fill="#7a4c26"/>',
        ],
      },
    ],
  },
  {
    name: 'Ladder',
    group: 'In the way',
    words: 'climb up steps',
    box: [28, 38],
    scale: 2,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M7 2 L10 2 L10 36 L7 36 Z" fill="#a06a3b"/><path d="M18 2 L21 2 L21 36 L18 36 Z" fill="#a06a3b"/><path d="M19.5 2 L21 2 L21 36 L19.5 36 Z" fill="#7a4c26" stroke="none"/><path d="M10 8 H18 M10 14 H18 M10 20 H18 M10 26 H18 M10 32 H18" fill="none" stroke-width="2.6"/><path d="M10 8 H18 M10 14 H18 M10 20 H18 M10 26 H18 M10 32 H18" fill="none" stroke="#a06a3b" stroke-width="1.4"/>',
        ],
      },
    ],
  },
  {
    name: 'Lamp',
    group: 'In the way',
    words: 'light street post lantern',
    box: [24, 44],
    scale: 2,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M4 7 L1.5 4.5 M20 7 L22.5 4.5 M3 12 L0.5 12 M21 12 L23.5 12" fill="none" stroke-width="2.6"/><path d="M4 7 L1.5 4.5 M20 7 L22.5 4.5 M3 12 L0.5 12 M21 12 L23.5 12" fill="none" stroke="#ffd34d" stroke-width="1.3"/><path d="M10 42 L11 12 L13 12 L14 42 Z" fill="#2e6da4"/><path d="M13 12 L14 42 L12.5 42 L12.5 12 Z" fill="#1f456e" stroke="none"/><path d="M8 42 L16 42 L16 44 L8 44 Z" fill="#1f456e"/><path d="M7 10 L17 10 L18 4 L6 4 Z" fill="#ffd34d"/><path d="M13 10 L18 4 L17 4 L13.5 10 Z" fill="#dd9f1f" stroke="none"/><path d="M10.5 10 L13.5 10 L13.5 13 L10.5 13 Z" fill="#1f456e"/><path d="M8 1 L16 1 L17 4 L7 4 Z" fill="#1f456e"/>',
        ],
      },
    ],
    body: [9, 2, 6, 42],
  },
  {
    name: 'Stall',
    group: 'In the way',
    words: 'shop market sell',
    box: [48, 38],
    scale: 2,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M4 10 L44 10 L40 4 L8 4 Z" fill="#ef6a4a"/><path d="M14 4 L18 10 L14 10 L10 4 Z M28 4 L32 10 L28 10 L24 4 Z" fill="#fffaf0" stroke="none"/><path d="M8 10 V34 M40 10 V34" fill="none" stroke="#7a4c26" stroke-width="2.6"/><path d="M4 26 L44 26 L44 31 L4 31 Z" fill="#a06a3b"/><path d="M4 31 L44 31 L44 34 L4 34 Z" fill="#7a4c26"/><path d="M10 20 L16 20 L16 26 L10 26 Z" fill="#ffd34d"/><path d="M20 19 L27 19 L27 26 L20 26 Z" fill="#5da35a"/><path d="M31 20 L38 20 L38 26 L31 26 Z" fill="#3fa7a0"/><path d="M10 20 L16 20 L16 22 L10 22 Z" fill="#dd9f1f" stroke="none"/><path d="M8 4 L40 4" fill="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Sign',
    group: 'To show the way',
    words: 'post board words',
    box: [32, 28],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M14 12 L14 26 L18 26 L18 12 Z" fill="#7a4c26"/><path d="M3 4 L29 4 L29 13 L3 13 Z" fill="#a06a3b"/><path d="M24 4 L29 4 L29 13 L24 13 Z" fill="#7a4c26" stroke="none"/><path d="M7 7 L20 7 M7 10 L16 10" fill="none" stroke-width="1.6"/><circle cx="26" cy="8.5" r="1.4" fill="#ffd34d"/><path d="M12 26 L20 26 L20 28 L12 28 Z" fill="#7a4c26"/>',
        ],
      },
    ],
  },
  {
    name: 'Arrow',
    group: 'To show the way',
    words: 'direction point go right',
    box: [28, 18],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M2 7 L18 7 L18 3 L27 9 L18 15 L18 11 L2 11 Z" fill="#ffd34d"/><path d="M18 11 L27 9 L18 7 Z" fill="#dd9f1f" stroke="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Flag',
    group: 'To show the way',
    words: 'goal finish end start pole',
    box: [32, 28],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 4,
        frames: [
          '<path d="M6 2 L6 26" fill="none" stroke-width="3.4"/><path d="M6 2 L6 26" fill="none" stroke="#7a4c26" stroke-width="1.8"/><circle cx="6" cy="2" r="1.8" fill="#ffd34d"/><path d="M7 4 L28 6 Q24 11 28 14 L7 14 Z" fill="#ef6a4a"/><path d="M24 5.5 L28 6 Q24 11 28 14 L24 14 Q27 11 24 5.5 Z" fill="#c4452c" stroke="none"/><path d="M4 26 L8 26 L8 28 L4 28 Z" fill="#7a4c26"/>',
          '<path d="M6 2 L6 26" fill="none" stroke-width="3.4"/><path d="M6 2 L6 26" fill="none" stroke="#7a4c26" stroke-width="1.8"/><circle cx="6" cy="2" r="1.8" fill="#ffd34d"/><path d="M7 4 L28 2 Q24 9 28 14 L7 14 Z" fill="#ef6a4a"/><path d="M24 3 L28 2 Q24 9 28 14 L24 14 Q27 9 24 3 Z" fill="#c4452c" stroke="none"/><path d="M4 26 L8 26 L8 28 L4 28 Z" fill="#7a4c26"/>',
        ],
      },
    ],
  },
  {
    name: 'House',
    group: 'Outside',
    words: 'home building',
    box: [48, 40],
    scale: 2,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M12 38 L12 14 L36 14 L36 38 Z" fill="#f7ead0"/><path d="M30 14 L36 14 L36 38 L30 38 Z" fill="#d9c08f" stroke="none"/><path d="M6 15 L24 4 L42 15 Z" fill="#ef6a4a"/><path d="M24 4 L42 15 L36 15 L24 9 Z" fill="#c4452c" stroke="none"/><path d="M33 5 L36 5 L36 12 L33 12 Z" fill="#b8b0a4"/><path d="M16 19 L21 19 L21 24 L16 24 Z" fill="#2e6da4"/><path d="M27 19 L32 19 L32 24 L27 24 Z" fill="#2e6da4"/><path d="M18.5 19 L18.5 24 M27 21.5 L32 21.5 M16 21.5 L21 21.5" fill="none" stroke="#ffd34d" stroke-width="1.2"/><path d="M21.5 38 L21.5 27 L26.5 27 L26.5 38 Z" fill="#a06a3b"/><path d="M24.5 27 L26.5 27 L26.5 38 L24.5 38 Z" fill="#7a4c26" stroke="none"/><circle cx="25.5" cy="33" r="1.2" fill="#ffd34d"/><path d="M18 38 L30 38 L30 40 L18 40 Z" fill="#b8b0a4"/>',
        ],
      },
    ],
  },
  {
    name: 'Boat',
    group: 'Outside',
    words: 'ship sail sea',
    box: [48, 28],
    scale: 2,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M4 14 L44 14 Q42 24 32 25 L16 25 Q6 24 4 14 Z" fill="#2e6da4"/><path d="M30 14 Q42 17 32 25 L30 25 Z" fill="#1f456e" stroke="none"/><path d="M4 14 L44 14 L44 17 L4 17 Z" fill="#a06a3b"/><path d="M24 16 V3" fill="none" stroke="#7a4c26" stroke-width="2.4"/><path d="M24 3 L36 12 L24 12 Z" fill="#f7ead0"/><path d="M14 18 L30 18 L30 21 L14 21 Z" fill="#a06a3b"/><path d="M8 20 L2 26" fill="none" stroke-width="4"/><path d="M8 20 L2 26" fill="none" stroke="#a06a3b" stroke-width="2.4"/><path d="M2 26 L5 24 L4 28 Z" fill="#7a4c26"/>',
        ],
      },
    ],
    body: [4, 12, 40, 12],
  },
  {
    name: 'Cloud',
    group: 'Outside',
    words: 'sky weather',
    box: [36, 24],
    scale: 2,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<circle cx="11" cy="15" r="7" fill="#fffaf0"/><circle cx="20" cy="11" r="9" fill="#fffaf0"/><circle cx="28" cy="15" r="6" fill="#fffaf0"/><path d="M20 20 Q28 20 28 15 L28 16 Q30 19 28 20 Z" fill="#d9c08f" stroke="none"/><path d="M11 22 Q20 24 28 22 Q34 21 33 17 L33 20 Q32 22 28 22 Q20 23 12 22 Z" fill="#d9c08f" stroke="none"/><path d="M4 19 Q20 24 32 19" fill="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Puddle',
    group: 'Outside',
    words: 'water rain wet',
    box: [32, 14],
    scale: 2,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<ellipse cx="16" cy="8" rx="14" ry="5" fill="#3fa7a0"/><ellipse cx="16" cy="8" rx="10" ry="3.2" fill="#2e6da4"/><ellipse cx="11" cy="7" rx="4" ry="1.4" fill="#fffaf0" stroke="none"/><path d="M20 9 Q24 10 28 8" fill="none" stroke="#fffaf0" stroke-width="1.2"/>',
        ],
      },
    ],
  },
]
