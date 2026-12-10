/* ------------------------------------------------------------------
   Everything on the page comes from here.
   Each chapter has a sticker on the face. When you scroll to the
   chapter, the camera flies to its sticker.

   sticker.at = [yaw, pitch] in degrees, measured from the centre of
   the face (yaw: + is the person's left cheek / screen right,
   pitch: + is up). The sticker is projected onto whatever head
   model is loaded, so these work for the placeholder head and for
   your real avatar (models/avatar.glb).

   To use a real logo, drop a PNG in assets/stickers/ and set
   sticker.img. The white die-cut border is added automatically.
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
    title: 'Where I study',
    lines: [
      'Your college name here',            // TODO: college name
      'B.Tech, Computer Science · 20XX – 20XX', // TODO: degree and years
      'Coursework that turned into projects: operating systems, databases, computer architecture.',
    ],
    sticker: { at: [-38, 6], size: 0.32, rot: -12, label: 'COLLEGE', sub: 'logo goes here', icon: 'cap', bg: '#ffffff', fg: '#1b1b1b', accent: '#2f6df6' /* img: 'assets/stickers/college.png' */ },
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
    sticker: { at: [37, 8], size: 0.3, rot: 9, label: 'CoSyLab', sub: 'research intern', icon: 'flask', bg: '#e9ffe9', fg: '#0d4d23', accent: '#1aa34a' },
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
    sticker: { at: [40, -24], size: 0.28, rot: -6, label: '</> OSS', sub: 'arrow-rs · uno', icon: 'branch', bg: '#1d1f24', fg: '#ffffff', accent: '#ffb000' },
  },
  {
    id: 'freelance',
    kicker: '04 · Freelance',
    title: 'Built for clients',
    lines: [
      'Designed and shipped websites and web apps for independent clients.',
      'Owned scope, design, build and hand-off, end to end.',
    ],
    sticker: { at: [-42, -24], size: 0.28, rot: 14, label: 'FREELANCE', sub: 'for hire', icon: 'bag', bg: '#fff1c9', fg: '#4a2f00', accent: '#e08a00' },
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
    sticker: { at: [3, 25], size: 0.26, rot: 4, label: 'SHIP IT', sub: '15+ repos', icon: 'rocket', bg: '#ffe0e6', fg: '#5a0016', accent: '#ff3b5c' },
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
    sticker: { at: [-16, -46], size: 0.24, rot: -10, label: 'C · RUST', sub: 'JAVA · JS', icon: 'chip', bg: '#e6ecff', fg: '#13214d', accent: '#4a63ff' },
  },
  {
    id: 'contact',
    kicker: '07 · Say hi',
    title: "Let's build something",
    lines: [
      'Open to internships, freelance work and interesting problems.',
    ],
    link: { label: 'dhruvtnwr28@gmail.com', url: 'mailto:dhruvtnwr28@gmail.com' },
    sticker: { at: [18, -47], size: 0.24, rot: 12, label: 'SAY HI', sub: 'email me', icon: 'wave', bg: '#ffffff', fg: '#1b1b1b', accent: '#ff7a00' },
  },
];
