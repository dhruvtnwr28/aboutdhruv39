/* ------------------------------------------------------------------
   Everything you read on the page lives here.

   RESUME entries are the camera stops, in order. Each one names the
   sticker the camera flies to and the video frame (head pose) the
   avatar turns to while you read it. Frames run 44-188 (even numbers);
   114 faces the camera, lower numbers turn to the viewer's left,
   higher numbers to the right.
   ------------------------------------------------------------------ */

export const PROFILE = {
  name: 'Dhruv Tanwar',
  title: 'About Dhruv',
  intro: "I'm Dhruv, a developer who likes building things end to end. Interfaces people enjoy, systems that hold up under load, and the occasional patch to infrastructure other people depend on. Every sticker on my face is a chapter. Scroll, and I'll show you.",
  email: 'dhruvtnwr28@gmail.com',
  github: 'https://github.com/dhruvtnwr28',
  chrome: {
    tl: ['Dhruv Tanwar', 'Developer'],
    tr: 'Portfolio — 2026',
    bl: 'Code · Systems · Play',
    right: 'Based in Delhi',
  },
};

export const RESUME = [
  {
    sticker: 'iiitd', pose: 150,
    period: 'B.Tech · Computer Science',
    place: 'IIIT-Delhi',
    role: 'Where it started',
    points: [
      'Operating systems, databases and computer architecture, each one turned into a project.',
      'Built a Unix shell with an MLFQ scheduler, a RISC-V simulator and a university ERP along the way.',
    ],
  },
  {
    sticker: 'cosylabs', pose: 60,
    period: '2026',
    place: 'CoSyLab · IIIT-Delhi',
    role: 'Research intern',
    logo: 'assets/stickers/cosylabs.png',
    points: [
      'Co-built IngredientIQ, a food-literacy game live on the lab website, with Dhruv Dagar and Shaffil Saini.',
      'Designed guest-to-account progress merging, the daily challenge API and the streak engine.',
    ],
    links: [{ label: 'Play IngredientIQ', url: 'https://cosylab.iiitd.edu.in/ingredient-iq' }],
  },
  {
    sticker: 'oss', pose: 184,
    period: '2026 – Now',
    place: 'Open source',
    role: 'Patches upstream',
    points: [
      'Apache Arrow (arrow-rs, Rust): boolean interleave benchmarks, and a faster boolean interleave kernel in progress.',
      'Uno Platform: fixed stale platform and Gitpod documentation.',
      'KanaDojo: Japanese idiom content.',
    ],
    links: [{ label: 'arrow-rs', url: 'https://github.com/apache/arrow-rs' }, { label: 'uno', url: 'https://github.com/unoplatform/uno' }],
  },
  {
    sticker: 'freelance', pose: 140,
    period: 'Ongoing',
    place: 'Freelance',
    role: 'Websites and web apps for clients',
    points: [
      'Owned scope, design, build and hand-off, end to end.',
    ],
  },
  {
    sticker: 'rocket', pose: 86,
    period: '15+ repositories',
    place: 'Shipped',
    role: 'Things I built',
    points: [
      'RunwayOne: airline operations platform on Spring Boot and MySQL with live server-sent events.',
      'UniFLIX ERP: university ERP in Java Swing with admin, instructor and student roles.',
      'OS shell + MLFQ scheduler in C · RISC-V simulator in Python.',
    ],
    links: [{ label: 'All repositories', url: 'https://github.com/dhruvtnwr28?tab=repositories' }],
  },
  {
    sticker: 'rust', pose: 128,
    period: 'Toolbox',
    place: 'What I reach for',
    role: 'The R is for Rust',
    points: [
      'React · TypeScript · Node · Express · Spring Boot',
      'C · Rust · Java · Python · MongoDB · MySQL',
      'three.js · WebGL / GLSL · Git · Linux',
    ],
  },
  {
    sticker: 'hi', pose: 114,
    period: 'Say hi',
    place: "Let's build something",
    role: 'Open to internships, freelance work and hard problems.',
    links: [{ label: 'dhruvtnwr28@gmail.com', url: 'mailto:dhruvtnwr28@gmail.com' }, { label: 'GitHub', url: 'https://github.com/dhruvtnwr28' }],
  },
];

/* Works gallery: pinned, slides in from the right. Every line links to the real thing. */
export const WORKS = {
  title: 'Works',
  hint: 'Keep scrolling',
  sections: [
    {
      no: '01', title: 'Research', tagline: 'CoSyLab · IIIT-Delhi', cover: 'assets/stickers/cosylabs.png',
      items: [
        { name: 'IngredientIQ', meta: 'Live', tags: ['MERN', 'Game'], url: 'https://cosylab.iiitd.edu.in/ingredient-iq' },
        { name: 'IngredientIQ source', tags: ['GitHub'], url: 'https://github.com/dhruv-dagar/IngredientIQ' },
      ],
    },
    {
      no: '02', title: 'Platforms', tagline: 'Full-stack systems', cover: 'assets/stickers/rocket.png',
      items: [
        { name: 'RunwayOne', meta: 'Spring Boot', tags: ['MySQL', 'SSE'], url: 'https://github.com/dhruvtnwr28/RunwayOne---Intelligent-Airline-Operations-Platform-' },
        { name: 'UniFLIX ERP', meta: 'Java', tags: ['Swing', 'SQL'], url: 'https://github.com/dhruvtnwr28/UniFLIX-ERP' },
        { name: 'Fleet Management System', meta: 'Java', tags: ['OOP'], url: 'https://github.com/dhruvtnwr28/Updated-Fleet-management-System' },
      ],
    },
    {
      no: '03', title: 'Systems', tagline: 'Below the abstractions', cover: 'assets/stickers/braces.png',
      items: [
        { name: 'OS shell + MLFQ scheduler', meta: 'C', tags: ['POSIX'], url: 'https://github.com/dhruvtnwr28/SimpleUnixCommandLineInterpreter' },
        { name: 'RISC-V simulator', meta: 'Python', tags: ['ISA'], url: 'https://github.com/dhruvtnwr28/RISC-V-Instruction-Set-Simulator' },
        { name: 'DBMS coursework', meta: 'SQL', url: 'https://github.com/dhruvtnwr28/DBMS' },
      ],
    },
    {
      no: '04', title: 'Open source', tagline: 'Patches upstream', cover: 'assets/stickers/oss.png',
      items: [
        { name: 'apache/arrow-rs', meta: 'Rust', tags: ['Benchmarks', 'Kernels'], url: 'https://github.com/apache/arrow-rs' },
        { name: 'unoplatform/uno', meta: 'Docs', tags: ['C#'], url: 'https://github.com/unoplatform/uno' },
        { name: 'lingdojo/kana-dojo', meta: 'Content', url: 'https://github.com/lingdojo/kana-dojo' },
      ],
    },
    {
      no: '05', title: 'On the web', tagline: 'Portfolios and experiments', cover: 'assets/stickers/car.png',
      items: [
        { name: 'Six Stones', meta: 'WebGL', tags: ['Shaders'], url: 'https://dhruvtnwr28.github.io/dhruv_avengers_portfolio/' },
        { name: 'This site', meta: 'three.js', tags: ['Source'], url: 'https://github.com/dhruvtnwr28/aboutdhruv39' },
        { name: 'Summer study dashboard', meta: 'HTML', url: 'https://github.com/dhruvtnwr28/summer-dashboard' },
      ],
    },
  ],
};
