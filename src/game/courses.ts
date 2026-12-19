export type CourseId = 0 | 5 | 6 | 7 | 8 | 10 | 11 | 12;

export interface CourseInfo {
  id: CourseId;
  number: string;
  name: string;
  difficulty: string;
  plates: number;
  description: string;
  accent: string;
  sectors: readonly [string, string, string, string];
}

export const COURSES: readonly CourseInfo[] = [
  {
    id: 0,
    number: '01',
    name: 'Moss Grotto',
    difficulty: 'STANDARD',
    plates: 5,
    description: 'Needle slash, pogo thorns, and weave Silk across the emerald ruins.',
    accent: '#4ADE80',
    sectors: ['MOSS GROTTO', 'SILK WELL', 'BRIAR SHAFT', 'BELL SHRINE'],
  },
  {
    id: 5,
    number: '02',
    name: 'Bonebottom',
    difficulty: 'HARD',
    plates: 5,
    description: 'Wider chasms, sweeping bone-saws, and fast pogo transfers.',
    accent: '#E59500',
    sectors: ['OUTSKIRTS', 'CROSSING', 'CARAPACE', 'BONEBOTTOM'],
  },
  {
    id: 6,
    number: '03',
    name: 'Marrow Steps',
    difficulty: 'EXPERT',
    plates: 4,
    description: 'Four Masks through crumbling shell-stone and timed spore beams.',
    accent: '#FB923C',
    sectors: ['ASHEN STEP', 'THORNWELL', 'FRACTURE', 'MARROW GATE'],
  },
  {
    id: 7,
    number: '04',
    name: 'Deep Docks',
    difficulty: 'BRUTAL',
    plates: 4,
    description: 'Relentless thorns and tight healing windows. Master the Needle.',
    accent: '#D93848',
    sectors: ['BLACK MOSS', 'LIVE BRIAR', 'PLUNGE', 'DEEP DOCKS'],
  },
  {
    id: 8,
    number: '05',
    name: 'Moss Titan',
    difficulty: 'BOSS',
    plates: 5,
    description: 'Traverse the overgrown vault, then slay the Chitin Moss Titan.',
    accent: '#34D399',
    sectors: ['APPROACH', 'OVERGROWTH', 'SEALED ARCH', 'MOSS TITAN'],
  },
  {
    id: 10,
    number: '06',
    name: 'Silkstorm Trial',
    difficulty: 'TRIAL',
    plates: 5,
    description: 'Durable Husks, Armored Shells & a parryable Warden — a Style gauntlet for S → SS → SSS combos.',
    accent: '#FBBF24',
    sectors: ['GAUNTLET', 'SHELLS', 'WARDEN', 'TRIAL'],
  },
  {
    id: 11,
    number: '07',
    name: 'Twin Vaults',
    difficulty: '2 BOSSES',
    plates: 5,
    description: 'Parry the Spore Warden, then cross the bridge to face the Moss Titan.',
    accent: '#FB7185',
    sectors: ['FORECOURT', 'SPORE WARDEN', 'SILK BRIDGE', 'MOSS TITAN'],
  },
  {
    id: 12,
    number: '08',
    name: 'Infinite Loom',
    difficulty: 'ENDLESS',
    plates: 5,
    description: 'New seed every run. Cross each gate for 500 points. Keep your Masks and Silk.',
    accent: '#C4B5FD',
    sectors: ['LOOM', 'LOOM', 'LOOM', 'LOOM'],
  },
];

export function isCourseId(id: number): id is CourseId {
  return COURSES.some(course => course.id === id);
}

export function getCourse(id: number): CourseInfo {
  return COURSES.find((course) => course.id === id) ?? COURSES[0];
}
