export type CourseId = 0 | 5 | 6 | 7 | 8 | 10;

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
    description: 'Relentless thorns and tight Bind windows. Master the Needle.',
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
];

export function isCourseId(id: number): id is CourseId {
  return id === 0 || id === 5 || id === 6 || id === 7 || id === 8 || id === 10;
}

export function getCourse(id: number): CourseInfo {
  return COURSES.find((course) => course.id === id) ?? COURSES[0];
}
