// Thirty-four pictures: ideas from a second pack that a model on the owner's computer drew for us, most of them drawn
// afresh, Christmas 2026. CC0. Each frame is what goes inside one picture of `box`, as in harbour.ts.
import type { PackPicture } from './harbour.ts'

export const WILDS: readonly PackPicture[] = [
  {
    name: 'Knight',
    group: 'Characters',
    words: 'person hero soldier armour castle fight player walk',
    box: [40, 40],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M21.5 28h5v8h-5z" fill="#877d71"/><path d="M21.0 34.4h7.5v3h-7.5z" fill="#877d71"/><path d="M14 28h5v8h-5z" fill="#b8b0a4"/><path d="M13.5 34.4h7.5v3h-7.5z" fill="#877d71"/><path d="M12 18Q20 14.6 28 18L29 30Q20 33 11 30z" fill="#b8b0a4"/><path d="M16 17h8v14.6Q20 32.6 16 31.6z" fill="#ef6a4a"/><path d="M11.4 26.4Q20 29 28.6 26.4" fill="none" stroke-width="2.6"/><path d="M31 23L35.4 5 37.6 2 38.6 5.6 34 23.6z" fill="#dfe6ea"/><path d="M29.6 21.6l7 1.8" fill="none" stroke-width="3"/><circle cx="32" cy="25" r="2.3" fill="#b8b0a4"/><circle cx="20" cy="11" r="8.6" fill="#f2b98a"/><path d="M11.2 12.6Q9.6 1.6 20 1.6Q30.4 1.6 28.8 12.6L26 8.4Q20 6 14 8.4z" fill="#b8b0a4"/><path d="M20 2Q14-.4 11 3.6Q15 3.4 18.4 5z" fill="#ef6a4a"/><circle cx="18" cy="11.6" r="1.3" fill="#2a1a22" stroke="none"/><circle cx="24" cy="11.6" r="1.3" fill="#2a1a22" stroke="none"/><path d="M18.6 15q2.6 1.8 5 0" fill="none"/><path d="M5 18Q9.6 19 14 18V24Q13.4 29 9.5 31Q5.6 29 5 24z" fill="#2e6da4"/><path d="M9.5 20.6v6.8M7 23.4h5" fill="none" stroke="#ffd34d"/>',
        ],
      },
      {
        name: 'Walk',
        fps: 6,
        frames: [
          '<path d="M25 28h5v8h-5z" fill="#877d71"/><path d="M24.5 34.4h7.5v3h-7.5z" fill="#877d71"/><path d="M10.5 28h5v8h-5z" fill="#b8b0a4"/><path d="M10.0 34.4h7.5v3h-7.5z" fill="#877d71"/><path d="M12 18Q20 14.6 28 18L29 30Q20 33 11 30z" fill="#b8b0a4"/><path d="M16 17h8v14.6Q20 32.6 16 31.6z" fill="#ef6a4a"/><path d="M11.4 26.4Q20 29 28.6 26.4" fill="none" stroke-width="2.6"/><path d="M31 23L35.4 5 37.6 2 38.6 5.6 34 23.6z" fill="#dfe6ea"/><path d="M29.6 21.6l7 1.8" fill="none" stroke-width="3"/><circle cx="32" cy="25" r="2.3" fill="#b8b0a4"/><circle cx="20" cy="11" r="8.6" fill="#f2b98a"/><path d="M11.2 12.6Q9.6 1.6 20 1.6Q30.4 1.6 28.8 12.6L26 8.4Q20 6 14 8.4z" fill="#b8b0a4"/><path d="M20 2Q14-.4 11 3.6Q15 3.4 18.4 5z" fill="#ef6a4a"/><circle cx="18" cy="11.6" r="1.3" fill="#2a1a22" stroke="none"/><circle cx="24" cy="11.6" r="1.3" fill="#2a1a22" stroke="none"/><path d="M18.6 15q2.6 1.8 5 0" fill="none"/><path d="M5 18Q9.6 19 14 18V24Q13.4 29 9.5 31Q5.6 29 5 24z" fill="#2e6da4"/><path d="M9.5 20.6v6.8M7 23.4h5" fill="none" stroke="#ffd34d"/>',
          '<path d="M19 28h5v8h-5z" fill="#877d71"/><path d="M18.5 34.4h7.5v3h-7.5z" fill="#877d71"/><path d="M17 28h5v8h-5z" fill="#b8b0a4"/><path d="M16.5 34.4h7.5v3h-7.5z" fill="#877d71"/><g transform="translate(0 -1)"><path d="M12 18Q20 14.6 28 18L29 30Q20 33 11 30z" fill="#b8b0a4"/><path d="M16 17h8v14.6Q20 32.6 16 31.6z" fill="#ef6a4a"/><path d="M11.4 26.4Q20 29 28.6 26.4" fill="none" stroke-width="2.6"/><path d="M31 23L35.4 5 37.6 2 38.6 5.6 34 23.6z" fill="#dfe6ea"/><path d="M29.6 21.6l7 1.8" fill="none" stroke-width="3"/><circle cx="32" cy="25" r="2.3" fill="#b8b0a4"/><circle cx="20" cy="11" r="8.6" fill="#f2b98a"/><path d="M11.2 12.6Q9.6 1.6 20 1.6Q30.4 1.6 28.8 12.6L26 8.4Q20 6 14 8.4z" fill="#b8b0a4"/><path d="M20 2Q14-.4 11 3.6Q15 3.4 18.4 5z" fill="#ef6a4a"/><circle cx="18" cy="11.6" r="1.3" fill="#2a1a22" stroke="none"/><circle cx="24" cy="11.6" r="1.3" fill="#2a1a22" stroke="none"/><path d="M18.6 15q2.6 1.8 5 0" fill="none"/><path d="M5 18Q9.6 19 14 18V24Q13.4 29 9.5 31Q5.6 29 5 24z" fill="#2e6da4"/><path d="M9.5 20.6v6.8M7 23.4h5" fill="none" stroke="#ffd34d"/></g>',
        ],
      },
    ],
    body: [12, 4, 16, 33],
  },
  {
    name: 'Dragon',
    group: 'Monsters',
    words: 'dinosaur animal fire fantasy enemy walk',
    box: [46, 38],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M27 28h6v5h2v3.6h-8z" fill="#38733d"/><path d="M14 27Q4 29 3 19L1.6 15.6 7 16Q7 22 15 20z" fill="#5da35a"/><path d="M1.6 15.6L7.2 13.2 6.8 17.8z" fill="#ffd34d"/><path d="M20 20Q12 4 6 5Q11 9 10 14Q13 12.6 14 16.6Q17 15 19 22z" fill="#ffd34d"/><path d="M12 25Q14 17 24 17Q28 16 28 9Q29 3 36 4Q43.4 6 43 11Q42 15 36 14.6Q36 28 30 31H17Q11 31 12 25z" fill="#5da35a"/><path d="M35 15.6Q35 28 29.6 30.2H21Q29 27 30 17z" fill="#f6e6b8" stroke="none"/><path d="M29 6L26 1.4 31.4 3.2zM27.6 12.6L22.6 11 27.8 8.4z" fill="#ffd34d"/><circle cx="35" cy="8" r="2.3" fill="#fffaf0" stroke-width="1.1"/><circle cx="35.6" cy="8.2" r="1.3" fill="#2a1a22" stroke="none"/><circle cx="41" cy="8.6" r="0.7" fill="#2a1a22" stroke="none"/><path d="M36.6 12q3 .8 5.4-.4" fill="none"/><path d="M16 28h6v5h2v3.6h-8z" fill="#5da35a"/>',
        ],
      },
      {
        name: 'Walk',
        fps: 6,
        frames: [
          '<path d="M30 28h6v5h2v3.6h-8z" fill="#38733d"/><path d="M14 27Q4 29 3 19L1.6 15.6 7 16Q7 22 15 20z" fill="#5da35a"/><path d="M1.6 15.6L7.2 13.2 6.8 17.8z" fill="#ffd34d"/><path d="M20 20Q12 4 6 5Q11 9 10 14Q13 12.6 14 16.6Q17 15 19 22z" fill="#ffd34d"/><path d="M12 25Q14 17 24 17Q28 16 28 9Q29 3 36 4Q43.4 6 43 11Q42 15 36 14.6Q36 28 30 31H17Q11 31 12 25z" fill="#5da35a"/><path d="M35 15.6Q35 28 29.6 30.2H21Q29 27 30 17z" fill="#f6e6b8" stroke="none"/><path d="M29 6L26 1.4 31.4 3.2zM27.6 12.6L22.6 11 27.8 8.4z" fill="#ffd34d"/><circle cx="35" cy="8" r="2.3" fill="#fffaf0" stroke-width="1.1"/><circle cx="35.6" cy="8.2" r="1.3" fill="#2a1a22" stroke="none"/><circle cx="41" cy="8.6" r="0.7" fill="#2a1a22" stroke="none"/><path d="M36.6 12q3 .8 5.4-.4" fill="none"/><path d="M13 28h6v5h2v3.6h-8z" fill="#5da35a"/>',
          '<path d="M25 28h6v5h2v3.6h-8z" fill="#38733d"/><g transform="translate(0 -1)"><path d="M14 27Q4 29 3 19L1.6 15.6 7 16Q7 22 15 20z" fill="#5da35a"/><path d="M1.6 15.6L7.2 13.2 6.8 17.8z" fill="#ffd34d"/><path d="M20 21Q10 10 4 12Q9 15 9 19Q12 17 14 20Q17 18 19 23z" fill="#ffd34d"/><path d="M12 25Q14 17 24 17Q28 16 28 9Q29 3 36 4Q43.4 6 43 11Q42 15 36 14.6Q36 28 30 31H17Q11 31 12 25z" fill="#5da35a"/><path d="M35 15.6Q35 28 29.6 30.2H21Q29 27 30 17z" fill="#f6e6b8" stroke="none"/><path d="M29 6L26 1.4 31.4 3.2zM27.6 12.6L22.6 11 27.8 8.4z" fill="#ffd34d"/><circle cx="35" cy="8" r="2.3" fill="#fffaf0" stroke-width="1.1"/><circle cx="35.6" cy="8.2" r="1.3" fill="#2a1a22" stroke="none"/><circle cx="41" cy="8.6" r="0.7" fill="#2a1a22" stroke="none"/><path d="M36.6 12q3 .8 5.4-.4" fill="none"/></g><path d="M19 28h6v5h2v3.6h-8z" fill="#5da35a"/>',
        ],
      },
    ],
    body: [15, 6, 20, 30],
  },
  {
    name: 'Robot',
    group: 'Characters',
    words: 'machine metal space player enemy walk',
    box: [36, 37],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M21.4 26h3v7h-3z" fill="#877d71"/><path d="M19.4 32.4h7.4v3.6h-7.4z" fill="#877d71"/><path d="M13.9 26h3v7h-3z" fill="#877d71"/><path d="M11.9 32.4h7.4v3.6h-7.4z" fill="#877d71"/><path d="M8 19q-4 1-3.4 6M28 19q4 1 3.4 6" fill="none" stroke-width="3.4"/><circle cx="4.6" cy="26" r="2.3" fill="#ffd34d"/><circle cx="31.4" cy="26" r="2.3" fill="#ffd34d"/><path d="M9 17h18v10.4q0 2-2 2h-14q-2 0-2-2z" fill="#2e6da4"/><path d="M13 20h10v5.4h-10z" fill="#fffaf0"/><path d="M15 23.6l2-2 2 2 2-2" fill="none" stroke="#ef6a4a"/><path d="M18 5V2.6" fill="none"/><circle cx="18" cy="2.2" r="1.7" fill="#ef6a4a"/><path d="M8.6 5h18.8q2 0 2 2v7.4q0 2-2 2H8.6q-2 0-2-2V7q0-2 2-2z" fill="#b8b0a4"/><circle cx="14" cy="10" r="2.8" fill="#fffaf0" stroke-width="1.1"/><circle cx="14.7" cy="10.2" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="22" cy="10" r="2.8" fill="#fffaf0" stroke-width="1.1"/><circle cx="22.7" cy="10.2" r="1.25" fill="#2a1a22" stroke="none"/><path d="M15.4 14.4h5.4" fill="none"/>',
        ],
      },
      {
        name: 'Walk',
        fps: 6,
        frames: [
          '<path d="M24.9 26h3v7h-3z" fill="#877d71"/><path d="M22.9 32.4h7.4v3.6h-7.4z" fill="#877d71"/><path d="M10.4 26h3v7h-3z" fill="#877d71"/><path d="M8.4 32.4h7.4v3.6h-7.4z" fill="#877d71"/><path d="M8 19q-4 1-3.4 6M28 19q4 1 3.4 6" fill="none" stroke-width="3.4"/><circle cx="4.6" cy="26" r="2.3" fill="#ffd34d"/><circle cx="31.4" cy="26" r="2.3" fill="#ffd34d"/><path d="M9 17h18v10.4q0 2-2 2h-14q-2 0-2-2z" fill="#2e6da4"/><path d="M13 20h10v5.4h-10z" fill="#fffaf0"/><path d="M15 23.6l2-2 2 2 2-2" fill="none" stroke="#ef6a4a"/><path d="M18 5V2.6" fill="none"/><circle cx="18" cy="2.2" r="1.7" fill="#ef6a4a"/><path d="M8.6 5h18.8q2 0 2 2v7.4q0 2-2 2H8.6q-2 0-2-2V7q0-2 2-2z" fill="#b8b0a4"/><circle cx="14" cy="10" r="2.8" fill="#fffaf0" stroke-width="1.1"/><circle cx="14.7" cy="10.2" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="22" cy="10" r="2.8" fill="#fffaf0" stroke-width="1.1"/><circle cx="22.7" cy="10.2" r="1.25" fill="#2a1a22" stroke="none"/><path d="M15.4 14.4h5.4" fill="none"/>',
          '<path d="M18.9 26h3v7h-3z" fill="#877d71"/><path d="M16.9 32.4h7.4v3.6h-7.4z" fill="#877d71"/><path d="M16.4 26h3v7h-3z" fill="#877d71"/><path d="M14.4 32.4h7.4v3.6h-7.4z" fill="#877d71"/><g transform="translate(0 -1)"><path d="M8 19q-4 1-3.4 6M28 19q4 1 3.4 6" fill="none" stroke-width="3.4"/><circle cx="4.6" cy="26" r="2.3" fill="#ffd34d"/><circle cx="31.4" cy="26" r="2.3" fill="#ffd34d"/><path d="M9 17h18v10.4q0 2-2 2h-14q-2 0-2-2z" fill="#2e6da4"/><path d="M13 20h10v5.4h-10z" fill="#fffaf0"/><path d="M15 23.6l2-2 2 2 2-2" fill="none" stroke="#ef6a4a"/><path d="M18 5V2.6" fill="none"/><circle cx="18" cy="2.2" r="1.7" fill="#ef6a4a"/><path d="M8.6 5h18.8q2 0 2 2v7.4q0 2-2 2H8.6q-2 0-2-2V7q0-2 2-2z" fill="#b8b0a4"/><circle cx="14" cy="10" r="2.8" fill="#fffaf0" stroke-width="1.1"/><circle cx="14.7" cy="10.2" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="22" cy="10" r="2.8" fill="#fffaf0" stroke-width="1.1"/><circle cx="22.7" cy="10.2" r="1.25" fill="#2a1a22" stroke="none"/><path d="M15.4 14.4h5.4" fill="none"/></g>',
        ],
      },
    ],
    body: [9, 5, 18, 31],
  },
  {
    name: 'Snail',
    group: 'Characters',
    words: 'animal slow garden shell walk',
    box: [41, 28],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M4 25.6Q12 21 24 22Q28 21 28.6 13Q31 9.6 35 11Q39 13 37.6 18Q36 26 30 26H5Q2.6 26 4 25.6z" fill="#e9c98f"/><path d="M31.4 11.6L30 5M35.4 11.6L38 5.6" fill="none"/><circle cx="30" cy="4" r="2" fill="#fffaf0" stroke-width="1.2"/><circle cx="30.6" cy="4" r="0.9" fill="#2a1a22" stroke="none"/><circle cx="38" cy="4.6" r="2" fill="#fffaf0" stroke-width="1.2"/><circle cx="38.6" cy="4.6" r="0.9" fill="#2a1a22" stroke="none"/><path d="M33.6 17q2 1.2 3.6-.4" fill="none"/><circle cx="16" cy="14.4" r="10" fill="#ef6a4a"/><path d="M16 14.6q-.6-3 2-2.4 3 1.4 1.4 4.6-2.6 3.4-6 1-3.4-3.6-.8-7.6 3.6-4 8-1.8" fill="none" stroke="#fffaf0" stroke-width="2"/>',
        ],
      },
      {
        name: 'Walk',
        fps: 6,
        frames: [
          '<path d="M4 25.6Q12 21 24 22Q28 21 28.6 13Q31 9.6 35 11Q39 13 37.6 18Q36 26 31.8 26H3.2Q0.8 26 4 25.6z" fill="#e9c98f"/><path d="M31.4 11.6L30 5M35.4 11.6L38 5.6" fill="none"/><circle cx="30" cy="4" r="2" fill="#fffaf0" stroke-width="1.2"/><circle cx="30.6" cy="4" r="0.9" fill="#2a1a22" stroke="none"/><circle cx="38" cy="4.6" r="2" fill="#fffaf0" stroke-width="1.2"/><circle cx="38.6" cy="4.6" r="0.9" fill="#2a1a22" stroke="none"/><path d="M33.6 17q2 1.2 3.6-.4" fill="none"/><circle cx="16" cy="14.4" r="10" fill="#ef6a4a"/><path d="M16 14.6q-.6-3 2-2.4 3 1.4 1.4 4.6-2.6 3.4-6 1-3.4-3.6-.8-7.6 3.6-4 8-1.8" fill="none" stroke="#fffaf0" stroke-width="2"/>',
          '<path d="M4 25.6Q12 21 24 22Q28 21 28.6 13Q31 9.6 35 11Q39 13 37.6 18Q36 26 29.2 26H5.8Q3.4000000000000004 26 4 25.6z" fill="#e9c98f"/><path d="M31.4 11.6L30 5M35.4 11.6L38 5.6" fill="none"/><circle cx="30" cy="4" r="2" fill="#fffaf0" stroke-width="1.2"/><circle cx="30.6" cy="4" r="0.9" fill="#2a1a22" stroke="none"/><circle cx="38" cy="4.6" r="2" fill="#fffaf0" stroke-width="1.2"/><circle cx="38.6" cy="4.6" r="0.9" fill="#2a1a22" stroke="none"/><path d="M33.6 17q2 1.2 3.6-.4" fill="none"/><circle cx="16" cy="14.4" r="10" fill="#ef6a4a"/><path d="M16 14.6q-.6-3 2-2.4 3 1.4 1.4 4.6-2.6 3.4-6 1-3.4-3.6-.8-7.6 3.6-4 8-1.8" fill="none" stroke="#fffaf0" stroke-width="2"/>',
        ],
      },
    ],
    body: [8, 6, 28, 20],
  },
  {
    name: 'Bee',
    group: 'Characters',
    words: 'animal insect fly honey garden',
    box: [33, 29],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 12,
        frames: [
          '<path d="M14 13Q4 2 12 1.6Q19 2 18 12zM20 12Q22 1 28 3Q31 7 23 13z" fill="#e4f3fa"/><path d="M7 18.6L2.6 19.6 7 21.6z" fill="#2a1a22"/><ellipse cx="18" cy="19.6" rx="12" ry="8" fill="#ffd34d"/><path d="M12 12.8Q9.6 19.6 12 26.6H16.4Q14 19.6 16.4 11.8zM20 11.6Q18 19.6 20 27.6L24 26.6Q22 19.6 24 12.4z" fill="#2a1a22" stroke="none"/><circle cx="25" cy="17.6" r="2" fill="#fffaf0" stroke-width="1.1"/><circle cx="25.6" cy="17.8" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="29" cy="17.6" r="2" fill="#fffaf0" stroke-width="1.1"/><circle cx="29.6" cy="17.8" r="1.25" fill="#2a1a22" stroke="none"/><path d="M25.6 22.4q1.8 1 3.2-.4" fill="none"/>',
          '<path d="M14 14Q1 10 6 6Q12 4 18 13zM20 13Q26 3 31 8Q31 12 23 14z" fill="#e4f3fa"/><path d="M7 18.6L2.6 19.6 7 21.6z" fill="#2a1a22"/><ellipse cx="18" cy="19.6" rx="12" ry="8" fill="#ffd34d"/><path d="M12 12.8Q9.6 19.6 12 26.6H16.4Q14 19.6 16.4 11.8zM20 11.6Q18 19.6 20 27.6L24 26.6Q22 19.6 24 12.4z" fill="#2a1a22" stroke="none"/><circle cx="25" cy="17.6" r="2" fill="#fffaf0" stroke-width="1.1"/><circle cx="25.6" cy="17.8" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="29" cy="17.6" r="2" fill="#fffaf0" stroke-width="1.1"/><circle cx="29.6" cy="17.8" r="1.25" fill="#2a1a22" stroke="none"/><path d="M25.6 22.4q1.8 1 3.2-.4" fill="none"/>',
        ],
      },
    ],
    body: [6, 11, 24, 17],
  },
  {
    name: 'Slime',
    group: 'Monsters',
    words: 'blob jelly enemy baddie walk hop',
    box: [36, 30],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M5 27Q5 6 18 6Q31 6 31 27Q31 29 29 29H7Q5 29 5 27z" fill="#3fa7a0"/><path d="M10 16Q11 11.4 15 10.4" fill="none" stroke="#fffaf0" stroke-width="2.6"/><circle cx="16" cy="16" r="2.9" fill="#fffaf0" stroke-width="1.1"/><circle cx="16.7" cy="16.2" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="24" cy="16" r="2.9" fill="#fffaf0" stroke-width="1.1"/><circle cx="24.7" cy="16.2" r="1.25" fill="#2a1a22" stroke="none"/><path d="M17.6 21.6q2.6 1.8 5 0" fill="none"/>',
        ],
      },
      {
        name: 'Walk',
        fps: 6,
        frames: [
          '<path d="M3 27Q2 14 18 13Q34 14 33 27Q33 29 31 29H5Q3 29 3 27z" fill="#3fa7a0"/><path d="M8 21Q9 17 13 16.4" fill="none" stroke="#fffaf0" stroke-width="2.6"/><circle cx="16" cy="20.4" r="2.7" fill="#fffaf0" stroke-width="1.1"/><circle cx="16.7" cy="20.6" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="24" cy="20.4" r="2.7" fill="#fffaf0" stroke-width="1.1"/><circle cx="24.7" cy="20.6" r="1.25" fill="#2a1a22" stroke="none"/><path d="M17.6 25q2.6 1.6 5 0" fill="none"/>',
          '<g transform="translate(0 -2)"><path d="M5 27Q5 6 18 6Q31 6 31 27Q31 29 29 29H7Q5 29 5 27z" fill="#3fa7a0"/><path d="M10 16Q11 11.4 15 10.4" fill="none" stroke="#fffaf0" stroke-width="2.6"/><circle cx="16" cy="16" r="2.9" fill="#fffaf0" stroke-width="1.1"/><circle cx="16.7" cy="16.2" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="24" cy="16" r="2.9" fill="#fffaf0" stroke-width="1.1"/><circle cx="24.7" cy="16.2" r="1.25" fill="#2a1a22" stroke="none"/><path d="M17.6 21.6q2.6 1.8 5 0" fill="none"/></g>',
        ],
      },
    ],
    body: [6, 8, 24, 21],
  },
  {
    name: 'Bat',
    group: 'Monsters',
    words: 'animal fly night cave vampire enemy',
    box: [42, 27],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M14 15Q9 3 1.6 4Q4 8 3 13Q7 11.6 8.4 15.6Q11 14 14 19zM28 15Q33 3 40.4 4Q38 8 39 13Q35 11.6 33.6 15.6Q31 14 28 19z" fill="#654a8c"/><path d="M13.6 12L13 4.6 18.4 8zM28.4 12L29 4.6 23.6 8z" fill="#8d6bb8"/><circle cx="21" cy="16" r="8.6" fill="#8d6bb8"/><circle cx="18" cy="14.4" r="2.6" fill="#fffaf0" stroke-width="1.1"/><circle cx="18.4" cy="14.6" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="24" cy="14.4" r="2.6" fill="#fffaf0" stroke-width="1.1"/><circle cx="24.4" cy="14.6" r="1.25" fill="#2a1a22" stroke="none"/><path d="M17.6 19.6q3.4 2 6.8 0" fill="none"/><path d="M18.6 20l1 2.4 1-2zM21.6 20.4l1 2.2 1-2.6z" fill="#fffaf0" stroke-width=".8"/>',
          '<path d="M14 16Q6 13 2 22Q6 20.6 8 24Q10 21 13 23zM28 16Q36 13 40 22Q36 20.6 34 24Q32 21 29 23z" fill="#654a8c"/><path d="M13.6 12L13 4.6 18.4 8zM28.4 12L29 4.6 23.6 8z" fill="#8d6bb8"/><circle cx="21" cy="16" r="8.6" fill="#8d6bb8"/><circle cx="18" cy="14.4" r="2.6" fill="#fffaf0" stroke-width="1.1"/><circle cx="18.4" cy="14.6" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="24" cy="14.4" r="2.6" fill="#fffaf0" stroke-width="1.1"/><circle cx="24.4" cy="14.6" r="1.25" fill="#2a1a22" stroke="none"/><path d="M17.6 19.6q3.4 2 6.8 0" fill="none"/><path d="M18.6 20l1 2.4 1-2zM21.6 20.4l1 2.2 1-2.6z" fill="#fffaf0" stroke-width=".8"/>',
        ],
      },
    ],
    body: [12, 8, 18, 17],
  },
  {
    name: 'Spider',
    group: 'Monsters',
    words: 'animal insect legs web enemy baddie walk',
    box: [40, 29],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M20 17Q8 3 2 27M20 17Q32 3 38 27" fill="none"/><path d="M20 17Q10 6 6.4 27M20 17Q30 6 33.6 27" fill="none"/><path d="M20 17Q12 9 10.8 27M20 17Q28 9 29.2 27" fill="none"/><circle cx="20" cy="16.6" r="9.4" fill="#6b5a86"/><path d="M13.6 11.6Q15 9.6 17 9" fill="none" stroke="#fffaf0" stroke-width="1.8"/><circle cx="17" cy="16" r="2.8" fill="#fffaf0" stroke-width="1.1"/><circle cx="17.4" cy="16.2" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="23" cy="16" r="2.8" fill="#fffaf0" stroke-width="1.1"/><circle cx="23.4" cy="16.2" r="1.25" fill="#2a1a22" stroke="none"/><path d="M17.6 21.4q2.4-1.6 4.8 0" fill="none"/>',
        ],
      },
      {
        name: 'Walk',
        fps: 6,
        frames: [
          '<path d="M20 17Q9.6 3 3.6 27M20 17Q33.6 3 39.6 27" fill="none"/><path d="M20 17Q8.4 6 4.8 27M20 17Q28.4 6 32 27" fill="none"/><path d="M20 17Q13.6 9 12.4 27M20 17Q29.6 9 30.8 27" fill="none"/><circle cx="20" cy="16.6" r="9.4" fill="#6b5a86"/><path d="M13.6 11.6Q15 9.6 17 9" fill="none" stroke="#fffaf0" stroke-width="1.8"/><circle cx="17" cy="16" r="2.8" fill="#fffaf0" stroke-width="1.1"/><circle cx="17.4" cy="16.2" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="23" cy="16" r="2.8" fill="#fffaf0" stroke-width="1.1"/><circle cx="23.4" cy="16.2" r="1.25" fill="#2a1a22" stroke="none"/><path d="M17.6 21.4q2.4-1.6 4.8 0" fill="none"/>',
          '<path d="M20 17Q6.4 3 0.4 27M20 17Q30.4 3 36.4 27" fill="none"/><path d="M20 17Q11.6 6 8 27M20 17Q31.6 6 35.2 27" fill="none"/><path d="M20 17Q10.4 9 9.2 27M20 17Q26.4 9 27.6 27" fill="none"/><circle cx="20" cy="16.6" r="9.4" fill="#6b5a86"/><path d="M13.6 11.6Q15 9.6 17 9" fill="none" stroke="#fffaf0" stroke-width="1.8"/><circle cx="17" cy="16" r="2.8" fill="#fffaf0" stroke-width="1.1"/><circle cx="17.4" cy="16.2" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="23" cy="16" r="2.8" fill="#fffaf0" stroke-width="1.1"/><circle cx="23.4" cy="16.2" r="1.25" fill="#2a1a22" stroke="none"/><path d="M17.6 21.4q2.4-1.6 4.8 0" fill="none"/>',
        ],
      },
    ],
    body: [11, 7, 18, 20],
  },
  {
    name: 'Rocket',
    group: 'Space',
    words: 'ship fly shoot player launch',
    box: [32, 44],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M16 2 Q24 8 24 18 L24 32 L8 32 L8 18 Q8 8 16 2 Z" fill="#fffaf0"/><path d="M18 2 Q24 8 24 18 L24 32 L18 32 Z" fill="#d9c08f" stroke="none"/><path d="M16 2 Q24 8 24 14 Q16 10 8 14 Q8 8 16 2 Z" fill="#ef6a4a"/><circle cx="16" cy="18" r="4.5" fill="#2e6da4"/><circle cx="14.5" cy="16.5" r="1.4" fill="#fffaf0" stroke="none"/><path d="M8 26 L2 34 L8 34 Z" fill="#ef6a4a"/><path d="M24 26 L30 34 L24 34 Z" fill="#ef6a4a"/><path d="M8 32 L24 32 L24 35 L8 35 Z" fill="#2e6da4"/><path d="M13 35 Q16 44 19 35 Q16 38 13 35 Z" fill="#ffd34d"/><path d="M14.5 35 Q16 40 17.5 35 Z" fill="#ef6a4a" stroke="none"/>',
        ],
      },
    ],
    body: [9, 3, 14, 36],
  },
  {
    name: 'Saucer',
    group: 'Space',
    words: 'ufo alien ship fly enemy',
    box: [44, 26],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M13 14Q13 3 22 3Q31 3 31 14z" fill="#bfe3f2"/><path d="M17 14Q17 7.6 22 7.6Q27 7.6 27 14z" fill="#5da35a"/><circle cx="20.4" cy="11" r="1.3" fill="#2a1a22" stroke="none"/><circle cx="24" cy="11" r="1.3" fill="#2a1a22" stroke="none"/><path d="M2 17Q8 12 22 12Q36 12 42 17Q36 24 22 24Q8 24 2 17z" fill="#b8b0a4"/><path d="M4 18.6Q12 21 22 21Q32 21 40 18.6Q35 23.2 22 23.2Q9 23.2 4 18.6z" fill="#877d71" stroke="none"/><circle cx="11" cy="17.4" r="1.9" fill="#ffd34d"/><circle cx="22" cy="18.4" r="1.9" fill="#ef6a4a"/><circle cx="33" cy="17.4" r="1.9" fill="#ffd34d"/>',
        ],
      },
    ],
    body: [6, 8, 32, 14],
  },
  {
    name: 'Meteor',
    group: 'Space',
    words: 'asteroid rock stone big',
    box: [36, 36],
    scale: 1.6,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M10 4 Q22 2 30 10 Q34 20 28 29 Q18 34 9 28 Q3 20 5 11 Q6 6 10 4 Z" fill="#b8b0a4"/><path d="M24 8 Q32 14 29 26 Q24 32 18 30 Q26 22 24 8 Z" fill="#877d71" stroke="none"/><circle cx="13" cy="13" r="3" fill="#877d71"/><circle cx="13" cy="13" r="1.2" fill="#b8b0a4" stroke="none"/><circle cx="23" cy="21" r="3.5" fill="#877d71"/><circle cx="23" cy="21" r="1.4" fill="#b8b0a4" stroke="none"/><circle cx="15" cy="25" r="2" fill="#877d71"/><path d="M8 10 Q12 7 17 7" fill="none" stroke="#fffaf0" stroke-width="1.4"/>',
        ],
      },
    ],
    body: [6, 5, 24, 27],
  },
  {
    name: 'Pebble',
    group: 'Space',
    words: 'asteroid rock stone meteor small',
    box: [24, 24],
    scale: 1.25,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M7 3 Q15 2 20 8 Q22 14 17 20 Q10 23 5 18 Q2 12 4 7 Q5 4 7 3 Z" fill="#b8b0a4"/><path d="M15 4 Q21 8 19 17 Q15 21 12 20 Q18 14 15 4 Z" fill="#877d71" stroke="none"/><circle cx="9" cy="9" r="2.2" fill="#877d71"/><circle cx="14" cy="15" r="2.6" fill="#877d71"/><path d="M6 7 Q9 5 12 5" fill="none" stroke="#fffaf0" stroke-width="1.3"/>',
        ],
      },
    ],
    body: [4, 3, 16, 18],
  },
  {
    name: 'Planet',
    group: 'Space',
    words: 'ring world star moon saturn',
    box: [38, 36],
    scale: 1.6,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<ellipse cx="18" cy="18" rx="17" ry="5" fill="#d9c08f" transform="rotate(-12 18 18)"/><circle cx="18" cy="18" r="12" fill="#2e6da4"/><path d="M7 14 Q18 10 29 14 Q18 18 7 14 Z" fill="#ef6a4a" stroke="none"/><path d="M6 20 Q18 16 30 20 Q18 24 6 20 Z" fill="#ffd34d" stroke="none"/><path d="M25 8 Q30 13 30 20 Q26 15 25 8 Z" fill="#1f456e" stroke="none"/><circle cx="12" cy="13" r="2" fill="#fffaf0" stroke="none"/><path d="M3 20 Q18 31 33 20" fill="none" stroke-width="6"/><path d="M3 20 Q18 31 33 20" fill="none" stroke="#d9c08f" stroke-width="3.6"/>',
        ],
      },
    ],
    body: [7, 6, 22, 24],
  },
  {
    name: 'Laser',
    group: 'Space',
    words: 'shot bullet bolt beam shoot',
    box: [34, 12],
    scale: 1.25,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M6 6Q6 2.6 10 2.6H26Q32 3.4 32 6Q32 8.6 26 9.4H10Q6 9.4 6 6z" fill="#ffd34d"/><path d="M12 6H27" fill="none" stroke="#fffaf0" stroke-width="2.4"/><path d="M1.6 3.6h3M1 6h2.6M1.6 8.4h3" fill="none" stroke="#ef6a4a"/>',
        ],
      },
    ],
    body: [8, 3, 24, 6],
  },
  {
    name: 'Gem',
    group: 'To collect',
    words: 'diamond jewel treasure crystal points',
    box: [28, 24],
    scale: 1.25,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M7 3H21L26 10 14 22 2 10z" fill="#3fa7a0"/><path d="M21 3L18 10 14 22 26 10z" fill="#237a7c" stroke="none"/><path d="M10 10L14 3 18 10z" fill="#c9efe9" stroke="none"/><path d="M7 3H21L26 10 14 22 2 10zM2 10H26M7 3L10 10 14 3 18 10 21 3M10 10L14 22 18 10" fill="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Potion',
    group: 'To collect',
    words: 'bottle magic drink health poison',
    box: [24, 32],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M10 4 L14 4 L14 10 Q20 14 20 21 Q20 29 12 29 Q4 29 4 21 Q4 14 10 10 Z" fill="#f7ead0"/><path d="M14 4 L14 10 Q20 14 20 21 Q20 29 12 29 L12 10 Z" fill="#d9c08f" stroke="none"/><path d="M6 20 Q12 15 18 20 Q18 27 12 27 Q6 27 6 20 Z" fill="#ef6a4a"/><path d="M14 20 Q18 22 18 26 Q16 27 14 26 Q15 23 14 20 Z" fill="#c4452c" stroke="none"/><circle cx="9.5" cy="22" r="1.2" fill="#fffaf0" stroke="none"/><path d="M9 2 L15 2 L15 5 L9 5 Z" fill="#a06a3b"/><path d="M9 2 L15 2 L15 3.5 L9 3.5 Z" fill="#7a4c26" stroke="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Sword',
    group: 'To collect',
    words: 'weapon knight fight blade',
    box: [32, 32],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M10 19L25 4L29.6 2.4 28 7L13 22z" fill="#dfe6ea"/><path d="M12 20.6L27 5.6" fill="none" stroke="#fff" stroke-width="1.4"/><path d="M6.6 17.6L14.4 25.4" fill="none" stroke-width="4.6"/><path d="M6.6 17.6L14.4 25.4" fill="none" stroke="#ffd34d" stroke-width="1.9"/><path d="M9.4 22.6L5 27" fill="none" stroke-width="4.4"/><path d="M9.4 22.6L5 27" fill="none" stroke="#a06a3b" stroke-width="1.8"/><circle cx="4.2" cy="27.8" r="2.2" fill="#ffd34d"/>',
        ],
      },
    ],
  },
  {
    name: 'Shield',
    group: 'To collect',
    words: 'armour knight protect safe',
    box: [28, 32],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M4 3 L24 3 L24 15 Q24 25 14 29 Q4 25 4 15 Z" fill="#2e6da4"/><path d="M14 3 L24 3 L24 15 Q24 25 14 29 Z" fill="#1f456e" stroke="none"/><path d="M7 6 L21 6 L21 15 Q21 22 14 25 Q7 22 7 15 Z" fill="#ffd34d" stroke="none"/><path d="M14 6 L14 25" fill="none" stroke="#dd9f1f" stroke-width="1.4"/><circle cx="14" cy="13" r="3" fill="#ef6a4a"/><circle cx="14" cy="13" r="1.2" fill="#ffd34d" stroke="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Scroll',
    group: 'To collect',
    words: 'paper map letter spell read treasure',
    box: [36, 26],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M7 5H29V21H7z" fill="#fffaf0"/><path d="M11 9.6h14M11 13h14M11 16.4h9" fill="none" stroke="#877d71"/><path d="M7 2.6Q10 2.6 10 5.4V20.6Q10 23.4 7 23.4Q4 23.4 4 20.6V5.4Q4 2.6 7 2.6zM29 2.6Q32 2.6 32 5.4V20.6Q32 23.4 29 23.4Q26 23.4 26 20.6V5.4Q26 2.6 29 2.6z" fill="#f6e6b8"/><circle cx="22.4" cy="18.6" r="2.4" fill="#ef6a4a"/>',
        ],
      },
    ],
  },
  {
    name: 'Cake',
    group: 'To collect',
    words: 'food birthday party candle eat',
    box: [34, 33],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<ellipse cx="17" cy="29" rx="14.6" ry="2.4" fill="#b8b0a4"/><path d="M5 17Q5 13.6 9 13.6H25Q29 13.6 29 17V27Q23 30 17 30Q11 30 5 27z" fill="#f6e6b8"/><path d="M5 17Q5 13.6 9 13.6H25Q29 13.6 29 17V19.6Q27 22.6 25 19.6Q23 24.6 21 20.4Q19 23.6 17 20.4Q15 24.6 13 20.4Q11 23 9 19.6Q7 22 5 19.6z" fill="#f49ac1"/><path d="M15.6 13.6V7.4h2.8v6.2z" fill="#fffaf0"/><path d="M17 2Q19.6 5 17 6.8Q14.4 5 17 2z" fill="#ffd34d"/><circle cx="9.6" cy="16.4" r="1.3" fill="#ef6a4a" stroke="none"/><circle cx="24.4" cy="16.4" r="1.3" fill="#ef6a4a" stroke="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Torch',
    group: 'To collect',
    words: 'fire light flame cave castle',
    box: [24, 36],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 6,
        frames: [
          '<path d="M10 20 L14 20 L13 34 L11 34 Z" fill="#a06a3b"/><path d="M12 20 L13 34 L12 34 L12 20 Z" fill="#7a4c26" stroke="none"/><path d="M12 0 Q19 8 17 15 Q15 20 12 20 Q9 20 7 15 Q5 8 12 0 Z" fill="#ffd34d"/><path d="M12 7 Q15 11 14 16 Q12 18 10 16 Q9 11 12 7 Z" fill="#ef6a4a"/><path d="M9 20 L15 20 L15 22 L9 22 Z" fill="#7a4c26"/>',
          '<path d="M10 20 L14 20 L13 34 L11 34 Z" fill="#a06a3b"/><path d="M12 20 L13 34 L12 34 L12 20 Z" fill="#7a4c26" stroke="none"/><path d="M12 4 Q19 10 17 16 Q15 20 12 20 Q9 20 7 16 Q5 10 12 4 Z" fill="#ffd34d"/><path d="M12 10 Q15 13 14 17 Q12 18.5 10 17 Q9 13 12 10 Z" fill="#ef6a4a"/><path d="M9 20 L15 20 L15 22 L9 22 Z" fill="#7a4c26"/>',
        ],
      },
    ],
    body: [7, 3, 10, 30],
  },
  {
    name: 'Bomb',
    group: 'To collect',
    words: 'explode fuse danger',
    box: [34, 34],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<circle cx="13" cy="19" r="11" fill="#1f456e"/><path d="M13 8 Q23 8 24 19 Q23 28 13 29 Q21 24 21 16 Q21 10 13 8 Z" fill="#2e6da4" stroke="none"/><ellipse cx="9" cy="14" rx="3" ry="4.5" fill="#fffaf0" stroke="none"/><path d="M11 9 L15 9 L15 6 L11 6 Z" fill="#877d71"/><path d="M15 7 Q21 2 24 6" fill="none" stroke-width="2.2"/><path d="M15 7 Q21 2 24 6" fill="none" stroke="#a06a3b" stroke-width="1.2"/><path d="M25 2 L26.2 4.2 L28.4 4.6 L26.8 6 L27.4 8.2 L25 7 L22.6 8.2 L23.2 6 L21.6 4.6 L23.8 4.2 Z" fill="#ffd34d"/>',
        ],
      },
    ],
    body: [3, 8, 22, 23],
  },
  {
    name: 'Stone',
    group: 'In the way',
    words: 'block wall solid platform castle side',
    box: [32, 32],
    scale: 1,
    room: 0,
    trait: 'solid',
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M0 0H32V32H0z" fill="#b8b0a4" stroke="none"/><path d="M0 26H32V32H0z" fill="#877d71" stroke="none"/><path d="M1 11H31M1 21.4H31M12 1V11M22 11V21.4M10 21.4V31" fill="none" stroke="#877d71"/><path d="M3.6 4h5M15 4h6" fill="none" stroke="#fffaf0"/><path d="M.8 .8H31.2V31.2H.8z" fill="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Grass',
    group: 'In the way',
    words: 'block ground earth platform solid jump side',
    box: [32, 32],
    scale: 1,
    room: 0,
    trait: 'solid',
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M0 0H32V32H0z" fill="#a06a3b" stroke="none"/><path d="M7 17h4M20 15h4M13 24h4M25 25h3M4 27h3" fill="none" stroke="#7a4c26" stroke-width="2"/><path d="M0 0H32V8Q29 13 26.6 9Q24 14 21 9.4Q18.6 13 16 9Q13 14 10.6 9.4Q8 13 5.4 9Q2.6 12.6 0 8z" fill="#5da35a" stroke="none"/><path d="M0 .8H32M0 8Q2.6 12.6 5.4 9Q8 13 10.6 9.4Q13 14 16 9Q18.6 13 21 9.4Q24 14 26.6 9Q29 13 32 8" fill="none"/><path d="M4 4.4h4M18 4.4h6" fill="none" stroke="#8fd070"/>',
        ],
      },
    ],
  },
  {
    name: 'Bridge',
    group: 'In the way',
    words: 'plank platform ledge wood jump side',
    box: [64, 14],
    scale: 1,
    room: 0,
    trait: 'oneWayLedge',
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M5 8h5v5.2h-5zM54 8h5v5.2h-5z" fill="#7a4c26"/><path d="M0 1H64V9H0z" fill="#a06a3b" stroke="none"/><path d="M0 6.4H64V9H0z" fill="#7a4c26" stroke="none"/><path d="M0 .9H64M0 9.1H64M16 1V9M32 1V9M48 1V9" fill="none"/><circle cx="3" cy="4.4" r="0.9" fill="#2a1a22" stroke="none"/><circle cx="13" cy="4.4" r="0.9" fill="#2a1a22" stroke="none"/><circle cx="19" cy="4.4" r="0.9" fill="#2a1a22" stroke="none"/><circle cx="29" cy="4.4" r="0.9" fill="#2a1a22" stroke="none"/><circle cx="35" cy="4.4" r="0.9" fill="#2a1a22" stroke="none"/><circle cx="45" cy="4.4" r="0.9" fill="#2a1a22" stroke="none"/><circle cx="51" cy="4.4" r="0.9" fill="#2a1a22" stroke="none"/><circle cx="61" cy="4.4" r="0.9" fill="#2a1a22" stroke="none"/>',
        ],
      },
    ],
    body: [0, 0, 64, 9],
  },
  {
    name: 'Spikes',
    group: 'In the way',
    words: 'danger sharp trap hurt side',
    box: [32, 16],
    scale: 1,
    room: 0,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M1 13.6L5.6 1.6 10.6 13.6zM11 13.6L16 1.6 21 13.6zM21.4 13.6L26.4 1.6 31 13.6z" fill="#dfe6ea"/><path d="M6.4 5L9.6 13H7zM16.8 5L20 13H17.4zM27.2 5L30 13H27.8z" fill="#877d71" stroke="none"/><path d="M0 13H32V15.6H0z" fill="#877d71" stroke="none"/><path d="M0 13H32M0 15.2H32" fill="none"/>',
        ],
      },
    ],
    body: [3, 5, 26, 11],
  },
  {
    name: 'Spring',
    group: 'In the way',
    words: 'bounce jump coil trampoline side',
    box: [24, 36],
    scale: 1.25,
    looks: [
      {
        name: 'Up',
        fps: 8,
        frames: [
          '<path d="M3 32 L21 32 L21 35 L3 35 Z" fill="#877d71"/><path d="M5 28 L19 28 L19 32 L5 32 Z" fill="#b8b0a4"/><path d="M7 28 L17 24 L7 20 L17 16 L7 12 L17 8" fill="none" stroke-width="3.4"/><path d="M7 28 L17 24 L7 20 L17 16 L7 12 L17 8" fill="none" stroke="#ffd34d" stroke-width="1.6"/><path d="M3 5 L21 5 L21 9 L3 9 Z" fill="#a06a3b"/><path d="M3 9 L21 9 L21 10 L3 10 Z" fill="#7a4c26" stroke="none"/>',
        ],
      },
      {
        name: 'Pressed',
        fps: 8,
        frames: [
          '<g transform="translate(0 12)"><path d="M3 20 L21 20 L21 23 L3 23 Z" fill="#877d71"/><path d="M5 16 L19 16 L19 20 L5 20 Z" fill="#b8b0a4"/><path d="M7 16 L17 13 L7 10" fill="none" stroke-width="3.4"/><path d="M7 16 L17 13 L7 10" fill="none" stroke="#ffd34d" stroke-width="1.6"/><path d="M3 6 L21 6 L21 10 L3 10 Z" fill="#a06a3b"/><path d="M3 10 L21 10 L21 11 L3 11 Z" fill="#7a4c26" stroke="none"/></g>',
        ],
      },
    ],
    body: [3, 5, 18, 30],
  },
  {
    name: 'Switch',
    group: 'In the way',
    words: 'lever on off press machine door',
    box: [28, 28],
    scale: 1.4,
    looks: [
      {
        name: 'Off',
        fps: 8,
        frames: [
          '<path d="M14 19L6 6" fill="none" stroke-width="4.6"/><path d="M14 19L6 6" fill="none" stroke="#b8b0a4" stroke-width="1.8"/><circle cx="6" cy="5.6" r="3.2" fill="#ef6a4a"/><path d="M7 20Q7 15.6 14 15.6Q21 15.6 21 20z" fill="#877d71"/><path d="M3 20H25V26H3z" fill="#b8b0a4"/><circle cx="14" cy="23" r="1.6" fill="#ef6a4a" stroke-width="1.2"/>',
        ],
      },
      {
        name: 'On',
        fps: 8,
        frames: [
          '<path d="M14 19L22 6" fill="none" stroke-width="4.6"/><path d="M14 19L22 6" fill="none" stroke="#b8b0a4" stroke-width="1.8"/><circle cx="22" cy="5.6" r="3.2" fill="#5da35a"/><path d="M7 20Q7 15.6 14 15.6Q21 15.6 21 20z" fill="#877d71"/><path d="M3 20H25V26H3z" fill="#b8b0a4"/><circle cx="14" cy="23" r="1.6" fill="#5da35a" stroke-width="1.2"/>',
        ],
      },
    ],
    body: [3, 14, 22, 12],
  },
  {
    name: 'Cave',
    group: 'In the way',
    words: 'door entrance exit dungeon dark castle',
    box: [38, 38],
    scale: 1.6,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M2 36V18Q3 2 19 2Q35 2 36 18V36z" fill="#b8b0a4"/><path d="M9 36V20Q9 10 19 10Q29 10 29 20V36z" fill="#1b1220"/><path d="M3 24h6M29 24h6M8 9l5 4M30 9l-5 4M19 2.6v7M3 31h6M29 31h6" fill="none" stroke="#877d71"/><circle cx="15.6" cy="22" r="2" fill="#fffaf0" stroke-width="1.1"/><circle cx="15.8" cy="22.2" r="1.25" fill="#2a1a22" stroke="none"/><circle cx="22.0" cy="22" r="2" fill="#fffaf0" stroke-width="1.1"/><circle cx="22.2" cy="22.2" r="1.25" fill="#2a1a22" stroke="none"/>',
        ],
      },
    ],
  },
  {
    name: 'Flagpole',
    group: 'To show the way',
    words: 'finish goal end checkpoint win flag',
    box: [26, 46],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M8 6V42" fill="none" stroke-width="4.4"/><path d="M8 6V42" fill="none" stroke="#b8b0a4" stroke-width="1.8"/><circle cx="8" cy="4.4" r="2.6" fill="#ffd34d"/><path d="M9.8 8H24L20 13 24 18H9.8z" fill="#ef6a4a"/><path d="M3 41h10v3.4H3z" fill="#877d71"/>',
        ],
      },
    ],
    body: [5, 3, 6, 41],
  },
  {
    name: 'Car',
    group: 'Outside',
    words: 'racing drive road vehicle player above',
    box: [28, 44],
    scale: 1.4,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M1.6 8h4v8h-4z" fill="#4a4048"/><path d="M1.6 28h4v8h-4z" fill="#4a4048"/><path d="M22.4 8h4v8h-4z" fill="#4a4048"/><path d="M22.4 28h4v8h-4z" fill="#4a4048"/><path d="M5 9Q5 2.4 14 2.4Q23 2.4 23 9V36Q23 41.6 14 41.6Q5 41.6 5 36z" fill="#ef6a4a"/><path d="M7.4 15Q14 11 20.6 15L19.4 20H8.6z" fill="#bfe3f2"/><path d="M8.6 20H19.4V31H8.6z" fill="#c4452c"/><path d="M8.6 31H19.4L20.4 35Q14 37.6 7.6 35z" fill="#bfe3f2"/><path d="M12 4V10.4M16 4V10.4" fill="none" stroke="#fffaf0"/><circle cx="8" cy="6.8" r="1.4" fill="#ffd34d" stroke-width="1"/><circle cx="20" cy="6.8" r="1.4" fill="#ffd34d" stroke-width="1"/>',
        ],
      },
    ],
    body: [5, 3, 18, 38],
  },
  {
    name: 'Cactus',
    group: 'Outside',
    words: 'plant desert prickle danger',
    box: [30, 38],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M11 36V8Q11 2 15 2Q19 2 19 8V36z" fill="#5da35a"/><path d="M11 24H8Q3 24 3 18V14Q3 11.6 5.4 11.6Q7.8 11.6 7.8 14V17.6Q7.8 19 11 19M19 20H21Q22.6 20 22.6 18V11Q22.6 8.6 25 8.6Q27.4 8.6 27.4 11V18.6Q27.4 25 22 25H19" fill="#5da35a"/><path d="M15 7v4M15 15v4M15 23v4M15 31v3" fill="none" stroke="#fffaf0" stroke-width="1.3"/><circle cx="15" cy="2.8" r="1.9" fill="#f49ac1"/>',
        ],
      },
    ],
    body: [10, 3, 10, 33],
  },
  {
    name: 'Mushroom',
    group: 'Outside',
    words: 'toadstool plant forest jump bounce',
    box: [34, 30],
    scale: 1.5,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M12 16L11 26Q17 29.4 23 26L22 16z" fill="#fffaf0"/><path d="M2 15Q3 2 17 2Q31 2 32 15Q32 18 28 18H6Q2 18 2 15z" fill="#ef6a4a"/><ellipse cx="11" cy="9" rx="3" ry="2.6" fill="#fffaf0" stroke="none"/><ellipse cx="21" cy="7" rx="2.4" ry="2" fill="#fffaf0" stroke="none"/><ellipse cx="26" cy="13" rx="2.2" ry="2" fill="#fffaf0" stroke="none"/><circle cx="14.8" cy="21.4" r="1.1" fill="#2a1a22" stroke="none"/><circle cx="19.2" cy="21.4" r="1.1" fill="#2a1a22" stroke="none"/><path d="M15.8 24q1.2 .8 2.4 0" fill="none" stroke-width="1.2"/>',
        ],
      },
    ],
  },
  {
    name: 'Pine',
    group: 'Outside',
    words: 'tree plant wood forest snow christmas',
    box: [36, 44],
    scale: 1.8,
    looks: [
      {
        name: 'Usual',
        fps: 8,
        frames: [
          '<path d="M15 34h6v8h-6z" fill="#a06a3b"/><path d="M18 2L27 14H22.6L31 25H25L34 36H2L11 25H5L13.4 14H9z" fill="#5da35a"/><path d="M18 2L27 14H22.6L31 25H25L34 36H24Q26 20 18 2z" fill="#38733d" stroke="none"/><path d="M18 2L27 14H22.6L31 25H25L34 36H2L11 25H5L13.4 14H9z" fill="none"/>',
        ],
      },
    ],
    body: [14, 8, 8, 34],
  },
]
