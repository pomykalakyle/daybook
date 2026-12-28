export const Landscape = () => <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 376" preserveAspectRatio="xMidYMax slice" width="300" height="376" fill="none">
  <defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stopColor="var(--sky)" stopOpacity="0"/>
      <stop offset=".36" stopColor="var(--sky)" stopOpacity=".88"/>
      <stop offset=".59" stopColor="var(--rose)" stopOpacity=".86"/>
      <stop offset=".77" stopColor="var(--accent)"/>
    </linearGradient>
    <radialGradient id="glow">
      <stop stopColor="var(--accent)" stopOpacity=".65"/>
      <stop offset="1" stopColor="var(--accent)" stopOpacity="0"/>
    </radialGradient>
    <linearGradient id="lake" x2="0" y2="1">
      <stop stopColor="var(--rose)"/>
      <stop offset=".62" stopColor="var(--sky)"/>
      <stop offset="1" stopColor="var(--base)"/>
    </linearGradient>
    <path id="pine" fill="currentColor" d="M0 0l-2 11 1-1-5 12 3-1-5 11 4-2-7 14 6-3-9 15 10-3-12 16 13-3-1 10h7l-1-10 14 3L5 53l9 3-9-14 6 2-7-14 4 2-5-11 3 1-5-13 1 2Z"/>
    <g id="grove">
      <use href="#pine" transform="translate(-8 16) scale(.47)"/>
      <use href="#pine" transform="translate(0) scale(.7)"/>
      <use href="#pine" transform="translate(9 18) scale(.46)"/>
      <use href="#pine" transform="translate(14 9) scale(.62)"/>
      <use href="#pine" transform="translate(22 24) scale(.4)"/>
      <use href="#pine" transform="translate(30 3) scale(.71)"/>
      <use href="#pine" transform="translate(42 22) scale(.44)"/>
    </g>
    <path id="spark" d="M0-6 1-1 5 0 1 1 0 6-1 1-5 0-1-1Z"/>
  </defs>
  <path fill="url(#sky)" d="M0 0h300v282H0z"/>
  <g fill="var(--ink)" opacity=".73">
    <circle cx="66" cy="39" r="1"/><circle cx="247" cy="64" r="1.2"/>
    <circle cx="141" cy="55" r="1.2"/><circle cx="76" cy="105" r="1"/>
    <circle cx="186" cy="85" r="1"/><circle cx="27" cy="123" r="1"/>
    <circle cx="283" cy="107" r="1.5"/><circle cx="116" cy="114" r="1.5"/>
    <circle cx="224" cy="133" r="1"/><circle cx="217" cy="27" r=".9"/>
    <circle cx="272" cy="28" r=".8"/><circle cx="30" cy="81" r=".9"/>
    <use href="#spark" x="61" y="78"/><use href="#spark" x="224" y="94"/>
    <use href="#spark" transform="translate(132 22) scale(.6)"/>
  </g>
  <circle cx="185" cy="199" r="108" fill="url(#glow)"/>
  <circle cx="185" cy="199" r="36" fill="var(--sun)"/>
  <g fill="var(--ink)" opacity=".32">
    <path d="M190 184q13-2 39-3l14-4 25-1 13 3 19-1v5Z"/>
    <path d="M0 163l32 1 11 5 34 2 17 3H0ZM86 190l29-5 11 2 21 1 37 3Z"/>
    <path d="M225 155l26-3 12 2 23 1Z"/>
  </g>
  <path fill="var(--far)" d="M0 226l39-17 7-1 18-9 44 15 13-1 16-7 6 1 16-4 13 6 12 3 9 6 45-22 37-7 25-5v96H0Z"/>
  <path fill="var(--ridge)" d="M0 221l20-11 9 1 9-10 10-4 15-17 7 3 13 15 8 3 15 12 7-1 9 7 9 2 19 13 25 6 16-12 16-5 9-11 10-3 18-10 13-14 7-2 20-18 16 5v110H0Z"/>
  <path fill="var(--ink)" opacity=".24" d="m63 180 7 3 13 15 8 3 15 12-21-9 1 4-18-15 1 7-9-10-9 8Zm221-15-15 22-16 8-4 7-15 6 10-9 13-14 7-2Z"/>
  <path fill="var(--selected)" d="M0 203l39 15 45 9 19 10 34 8 18 10 18-3 19-10 24-5 20-13 12 1 24-17 28-8v74H0Z"/>
  <path fill="url(#lake)" d="M0 262h300v114H0z"/>
  <g fill="var(--sun)" opacity=".84">
    <path d="M152 262h58l-33 2Zm14 4 39 1-43 1Zm-7 5h36l-24 2Zm22 4h29l-19 2Zm-13 5 29 1-19 2Zm-22 6 42-1 6 2Zm37 5 23 1-11 2Zm-21 6h21l-3 2Zm13 6 20 1-23 1Z"/>
  </g>
  <path stroke="var(--ink)" opacity=".25" d="M96 277h42m-34 12h22m94-8h39m-142 20h47m30 7h43m-105 8h32"/>
  <g color="var(--panel)" fill="currentColor">
    <use href="#grove" transform="translate(0 198) scale(.9)"/>
    <use href="#grove" transform="translate(39 223) scale(.6)"/>
    <use href="#grove" transform="translate(67 237) scale(.43)"/>
    <use href="#grove" transform="translate(89 246) scale(.3)"/>
    <use href="#grove" transform="translate(266 212) scale(.83)"/>
    <use href="#grove" transform="translate(242 238) scale(.46)"/>
    <use href="#grove" transform="translate(222 250) scale(.28)"/>
    <path d="M0 232l62 16 24 9 38 4 13 3-35 2 16 2-118 3ZM300 238l-40 13-22 9-35 6 38 2-17 2 76 3Z"/>
  </g>
  <g color="var(--base)" fill="currentColor">
    <path d="M0 260l41 18 23 16 41 11 25 15 30 8 27 1 27-10 46-17 40-26v100H0Z"/>
    <use href="#grove" transform="translate(11 197) scale(1.84)"/>
    <use href="#grove" transform="translate(69 262) scale(1.02)"/>
    <use href="#grove" transform="translate(103 291) scale(.57)"/>
    <use href="#grove" transform="translate(235 265) scale(1.02)"/>
    <use href="#grove" transform="translate(275 210) scale(1.5)"/>
    <use href="#pine" transform="translate(280 177) scale(1.6)"/>
    <use href="#pine" transform="translate(39 164) scale(1.9)"/>
    <use href="#pine" transform="translate(215 290) scale(.45)"/>
  </g>
</svg>
