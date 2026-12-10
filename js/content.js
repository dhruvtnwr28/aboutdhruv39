/* ------------------------------------------------------------------
   Everything on the page comes from here.
   Each chapter has a sticker on the face. When you scroll to the
   chapter, the camera flies to its sticker.

   sticker.at   = where it sits on the avatar, in pixels of the
                  portrait scaled to 1024 px wide (1024 x 1429)
   sticker.width = size on the avatar (the avatar is 2 units wide)
   sticker.img  = a die-cut PNG from assets/stickers/ (built by
                  tools/build_avatar.py, aspect read from the file);
                  without it the sticker is drawn from label / sub /
                  icon / colours.
   ------------------------------------------------------------------ */

export const PROFILE = {
  name: 'Dhruv Tanwar',
  hello: "hi, i'm dhruv",
  intro: 'A developer who likes building things end to end: interfaces people enjoy, systems that hold up, and the occasional patch to infrastructure other people depend on.',
  email: 'dhruvtnwr28@gmail.com',
  github: 'https://github.com/dhruvtnwr28',
};

export const CHAPTERS = [
  {
    id: 'school',
    kicker: '01 · Background',
    title: 'IIIT-Delhi',
    lines: [
      'B.Tech, Computer Science · 20XX – 20XX', // TODO: degree and years
      'Coursework that turned into projects: operating systems, databases, computer architecture.',
    ],
    sticker: { at: [652, 566], width: 0.36, rot: 8, img: 'assets/stickers/iiitd.png' },
  },
  {
    id: 'research',
    kicker: '02 · Research internship',
    title: 'CoSyLab, IIIT-Delhi',
    lines: [
      'Research intern · 2026',
      'Co-built IngredientIQ, a food-literacy game live on the lab website, with Dhruv Dagar and Shaffil Saini.',
      'Designed guest-to-account progress merging, the daily challenge API and the streak engine.',
    ],
    link: { label: 'Play IngredientIQ', url: 'https://cosylab.iiitd.edu.in/ingredient-iq' },
    sticker: { at: [363, 569], width: 0.36, rot: -9, img: 'assets/stickers/cosylabs.png' },
  },
  {
    id: 'oss',
    kicker: '03 · Open source',
    title: 'Patches upstream',
    lines: [
      'Apache Arrow (arrow-rs, Rust): boolean interleave benchmarks, and a faster boolean interleave kernel in progress.',
      'Uno Platform: fixed stale platform and Gitpod documentation.',
      'KanaDojo: Japanese idiom content.',
    ],
    link: { label: 'GitHub', url: 'https://github.com/dhruvtnwr28' },
    sticker: { at: [506, 374], width: 0.3, rot: -4, label: '</> OSS', sub: 'arrow-rs · uno', icon: 'branch', bg: '#1d1f24', fg: '#ffffff', accent: '#ffb000' },
  },
  {
    id: 'freelance',
    kicker: '04 · Freelance',
    title: 'Built for clients',
    lines: [
      'Designed and shipped websites and web apps for independent clients.',
      'Owned scope, design, build and hand-off, end to end.',
    ],
    sticker: { at: [640, 723], width: 0.3, rot: 12, label: 'FREELANCE', sub: 'for hire', icon: 'bag', bg: '#fff1c9', fg: '#4a2f00', accent: '#e08a00' },
  },
  {
    id: 'projects',
    kicker: '05 · Projects',
    title: 'Things I made',
    lines: [
      'RunwayOne: airline operations platform on Spring Boot and MySQL with live server-sent events.',
      'UniFLIX ERP: university ERP in Java Swing with admin, instructor and student roles.',
      'A Unix shell with an MLFQ scheduler in C, and a RISC-V instruction-set simulator in Python.',
    ],
    link: { label: 'All repositories', url: 'https://github.com/dhruvtnwr28?tab=repositories' },
    sticker: { at: [375, 723], width: 0.3, rot: -10, label: 'SHIP IT', sub: '15+ repos', icon: 'rocket', bg: '#ffe0e6', fg: '#5a0016', accent: '#ff3b5c' },
  },
  {
    id: 'skills',
    kicker: '06 · Toolbox',
    title: 'What I work with',
    lines: [
      'React · TypeScript · Node · Express · Spring Boot',
      'MongoDB · MySQL · C · Rust · Java · Python',
      'three.js · WebGL / GLSL · Git · Linux',
    ],
    sticker: { at: [506, 920], width: 0.3, rot: 5, label: 'C · RUST', sub: 'JAVA · JS', icon: 'chip', bg: '#e6ecff', fg: '#13214d', accent: '#4a63ff' },
  },
  {
    id: 'contact',
    kicker: '07 · Say hi',
    title: "Let's build something",
    lines: [
      'Open to internships, freelance work and interesting problems.',
    ],
    link: { label: 'dhruvtnwr28@gmail.com', url: 'mailto:dhruvtnwr28@gmail.com' },
    sticker: { at: [280, 1107], width: 0.36, rot: -8, label: 'SAY HI', sub: 'email me', icon: 'wave', bg: '#ffffff', fg: '#1b1b1b', accent: '#ff7a00' },
  },
];

/* Stickers that are only there for fun (no chapter). */
export const EXTRA_STICKERS = [
  { at: [735, 1024], width: 0.38, rot: 7, img: 'assets/stickers/car.png' },
];

/* Shown after the face tour: real repositories and live links. */
export const WORKS = [
  { title: 'IngredientIQ', tag: 'Research · live', text: 'Food-literacy game built at CoSyLab, IIIT-Delhi. MERN, guest sessions, Google sign-in, daily challenge.',
    links: [{ label: 'Live', url: 'https://cosylab.iiitd.edu.in/ingredient-iq' }, { label: 'Repo', url: 'https://github.com/dhruv-dagar/IngredientIQ' }], tone: '#2f9e5b' },
  { title: 'RunwayOne', tag: 'Platform', text: 'Intelligent airline operations platform. Spring Boot, MySQL, server-sent events.',
    links: [{ label: 'Repo', url: 'https://github.com/dhruvtnwr28/RunwayOne---Intelligent-Airline-Operations-Platform-' }], tone: '#2f6df6' },
  { title: 'UniFLIX ERP', tag: 'Desktop', text: 'University ERP in Java Swing with admin, instructor and student roles.',
    links: [{ label: 'Repo', url: 'https://github.com/dhruvtnwr28/UniFLIX-ERP' }], tone: '#d9480f' },
  { title: 'OS shell + MLFQ', tag: 'Systems · C', text: 'Unix-style shell with pipes and process control, a loader, and a multi-level feedback queue scheduler.',
    links: [{ label: 'Repo', url: 'https://github.com/dhruvtnwr28/SimpleUnixCommandLineInterpreter' }], tone: '#495057' },
  { title: 'RISC-V simulator', tag: 'Architecture · Python', text: 'Executes RISC-V programs instruction by instruction: R, I, S, B and J formats.',
    links: [{ label: 'Repo', url: 'https://github.com/dhruvtnwr28/RISC-V-Instruction-Set-Simulator' }], tone: '#7048e8' },
  { title: 'Six Stones', tag: 'WebGL portfolio', text: 'An earlier portfolio: raymarched crystals, a live medallion and a snap that turns half the page to dust.',
    links: [{ label: 'Live', url: 'https://dhruvtnwr28.github.io/dhruv_avengers_portfolio/' }, { label: 'Repo', url: 'https://github.com/dhruvtnwr28/dhruv_avengers_portfolio' }], tone: '#1f1a3d' },
  { title: 'apache/arrow-rs', tag: 'Open source · Rust', text: 'Boolean interleave benchmarks, and a faster boolean interleave kernel in progress.',
    links: [{ label: 'Upstream', url: 'https://github.com/apache/arrow-rs' }, { label: 'My fork', url: 'https://github.com/dhruvtnwr28/arrow-rs' }], tone: '#c92a2a' },
  { title: 'unoplatform/uno', tag: 'Open source · docs', text: 'Fixed stale platform and Gitpod documentation.',
    links: [{ label: 'Upstream', url: 'https://github.com/unoplatform/uno' }, { label: 'My fork', url: 'https://github.com/dhruvtnwr28/uno' }], tone: '#5c3ee8' },
];
