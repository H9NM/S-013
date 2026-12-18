// Store S-013 floor plan. One character = one 2 m x 2 m cell.
// #  outer / structural wall      p  showroom partition (lower, does not reach ceiling)
// D  staff door (anyone can open) K  keycard door
// G  locked glass entrance        H  hidden door (opens once every tape has been watched)
// .  floor
export const CELL = 2;
export const WALL_H = 4.2;
export const PART_H = 2.6;

export const MAP: string[] = [
  '########################################################################', // 0
  '#....................#..#......#..........#....#...........p...........#', // 1  warehouse | staff corridor | security office | restaurant | cafeteria kitchen  | children's department | bathrooms
  '#....................#..#......#..........#....#...........p...........#', // 2
  '#....................#..D......D..........#....#...........p...........#', // 3
  '#....................K..#......#..........D....D.......................#', // 4
  '#....................#..#......#..........#....#...........p...........#', // 5
  '#....................#..########..........#....#...........p...........#', // 6
  '#....................#..#......#..........#....#...........p...........#', // 7  electrical room
  '###..######D#####..###..#......#..........#....#pppp..pppppppppp..ppppp#', // 8
  '#.........p..........#..D......#####D###########...........p...........#', // 9  bedrooms | living room | (back corridor door)  | lighting | home office
  '#.........p..........#..#......D.......#.......#...........p...........#', // 10  back corridor | manager's office (keycard)
  '#.........p..........#..#......#.......#.......K.......................#', // 11
  '#.........p..........#..#......#.......K.......#...........p...........#', // 12
  '#.........p..........#..########.......#.......#...........p...........#', // 13
  '#..........pppppp....#..#......#.......#.......#...........p...........#', // 14  break room
  '#....................K..#......####################..#############..####', // 15
  '#....................#..D......#...............#.......................#', // 16  UNDERGROUND (stairs from the back corridor): storage | parking garage  | market hall
  '###..##..............#..#......#...............#.......................#', // 17  kitchens
  '#......p.............#..#......#...............#.......................#', // 18  entrance hall
  '#......p.............#..##########H##..........#.......................#', // 19  secret room behind the H door
  '#......p.............#.........#.....#.........#.......................#', // 20
  '#....................#.........#.....#.........#.......................#', // 21
  '#....................#.........#.....#.........#.......................#', // 22
  '##GGGG##################################################################', // 23
];

export const COLS = MAP[0].length;
export const ROWS = MAP.length;
export const WORLD_W = COLS * CELL;
export const WORLD_D = ROWS * CELL;

export function cellAt(c: number, r: number): string {
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return '#';
  return MAP[r][c];
}

export const isFloorChar = (ch: string) => ch === '.' || ch === 'D' || ch === 'K' || ch === 'H';

// Named areas used for spawning, patrols and HUD location names.
export interface Area { name: string; x0: number; z0: number; x1: number; z1: number; }
export const AREAS: Area[] = [
  { name: 'Warehouse', x0: 2, z0: 2, x1: 42, z1: 16 },
  { name: 'Bedrooms', x0: 2, z0: 18, x1: 20, z1: 34 },
  { name: 'Living rooms', x0: 22, z0: 18, x1: 42, z1: 28 },
  { name: 'Kitchens', x0: 16, z0: 30, x1: 42, z1: 46 },
  { name: 'Entrance', x0: 2, z0: 36, x1: 14, z1: 46 },
  { name: 'Staff corridor', x0: 44, z0: 2, x1: 48, z1: 40 },
  { name: 'Security office', x0: 50, z0: 2, x1: 62, z1: 12 },
  { name: 'Electrical room', x0: 50, z0: 14, x1: 62, z1: 26 },
  { name: 'Break room', x0: 50, z0: 28, x1: 62, z1: 38 },
  { name: 'Loading corridor', x0: 44, z0: 40, x1: 62, z1: 46 },
  { name: 'Restaurant', x0: 64, z0: 2, x1: 84, z1: 18 },
  { name: 'Cafeteria kitchen', x0: 86, z0: 2, x1: 94, z1: 18 },
  { name: 'Back corridor', x0: 64, z0: 20, x1: 78, z1: 30 },
  { name: "Manager's office", x0: 80, z0: 20, x1: 94, z1: 30 },
  { name: '???', x0: 64, z0: 40, x1: 74, z1: 46 },
  { name: 'Underground storage', x0: 64, z0: 32, x1: 80, z1: 46 },
  { name: "Children's department", x0: 96, z0: 2, x1: 118, z1: 16 },
  { name: 'Bathrooms', x0: 120, z0: 2, x1: 142, z1: 16 },
  { name: 'Lighting', x0: 96, z0: 17, x1: 118, z1: 30 },
  { name: 'Home office', x0: 120, z0: 17, x1: 142, z1: 30 },
  { name: 'Market hall', x0: 96, z0: 32, x1: 142, z1: 46 },
  { name: 'Parking garage', x0: 80, z0: 32, x1: 94, z1: 46 },
];

export function areaAt(x: number, z: number): string {
  for (const a of AREAS) if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) return a.name;
  return 'Showroom';
}
