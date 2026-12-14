export const KINGDOM_BOUNDS = { minX: -38, maxX: 38, minZ: -34, maxZ: 32 } as const
export const KINGDOM_CAMERA_BOUNDS = { minX: -41, maxX: 41, minZ: -37, maxZ: 35, minY: 0.65, maxY: 22 } as const
export const KINGDOM_SPAWN = { x: 0, y: 0, z: 26, yaw: Math.PI } as const

export const KINGDOM_NPC_COORDS = {
  pharaoh: { x: 18, z: 13, label: 'الفرعون', role: 'الطبقة الأولى · الأسرة المالكة' },
  vizier: { x: 5, z: -3, label: 'الوزير', role: 'الطبقة الثانية · الإدارة والكهنة' },
  craftsman: { x: -13, z: 8, label: 'الحرفي', role: 'الطبقة الثالثة · الحرفيون والموظفون' },
  worker: { x: -22, z: -5, label: 'العامل', role: 'الطبقة الرابعة · العمال والمنتجون' },
} as const

export const KINGDOM_STATION_COORDS = {
  office: { x: -18, z: -12, label: 'مكتب الحاكم', id: 'kingdom-evidence' },
  grainStore: { x: 5, z: -13, label: 'مخازن الغلال', id: 'vizier-grain' },
  brickStation: { x: -13, z: 2, label: 'ساحة الطوب', id: 'craftsman-bricks' },
  loomStation: { x: -22, z: -13, label: 'ورشة النسيج', id: 'worker-textiles' },
  returnGate: { x: 0, z: -30, label: 'بوابة العودة', id: 'kingdom-return' },
} as const

export type KingdomStructureKind =
  | 'ordinary-home'
  | 'middle-home'
  | 'wealthy-estate'
  | 'palace'
  | 'office'
  | 'granary'
  | 'workshop'
  | 'gate'

export type KingdomStructureFootprint = {
  id: string
  label: string
  x: number
  z: number
  w: number
  d: number
  kind: KingdomStructureKind
  labelX?: number
  labelZ?: number
}

export type KingdomStreetSegment = {
  id: string
  points: ReadonlyArray<readonly [number, number]>
  width: number
}

export const KINGDOM_STREETS: readonly KingdomStreetSegment[] = [
  // Main north-south royal spine from spawn (0, 26) to Return Gateway (0, -30)
  { id: 'central-avenue', points: [[0, 28], [0, -28.5]], width: 4.6 },
  // Southern residential lane connecting ordinary homes, middle homes, and noble estates
  { id: 'residential-lane', points: [[-30, 14.5], [22, 14.5]], width: 3.4 },
  // Artisans' lane linking brick workshop to weaving yard & office
  { id: 'artisan-lane', points: [[-13, 14.5], [-13, -7.5], [-22, -7.5], [-22, -13]], width: 3.0 },
  // Administrative avenue linking weaving yard, governor office, granary, and palace forecourt
  { id: 'admin-boulevard', points: [[-22, -7.5], [16.5, -7.5], [16.5, 13]], width: 3.6 },
  // Palace ceremonial approach from Pharaoh plaza (18, 13) to Palace portico (16.5, -1)
  { id: 'palace-walk', points: [[0, -1], [16.5, -1]], width: 4.0 },
]

export const KINGDOM_STRUCTURES: readonly KingdomStructureFootprint[] = [
  { id: 'hut-sw-1', label: 'بيوت بسيطة', x: -29, z: 21, w: 6.4, d: 5.4, kind: 'ordinary-home', labelX: -24.5, labelZ: 21.2 },
  { id: 'hut-sw-2', label: '', x: -19.5, z: 21.5, w: 7.0, d: 5.8, kind: 'ordinary-home' },
  { id: 'hut-w-worker', label: '', x: -29.5, z: 8, w: 6.2, d: 5.4, kind: 'ordinary-home' },
  { id: 'middle-home-s', label: 'مساكن متوسطة', x: -6.5, z: 21, w: 8.6, d: 6.6, kind: 'middle-home' },
  { id: 'middle-home-w', label: '', x: -20, z: 9, w: 6.8, d: 5.6, kind: 'middle-home' },
  { id: 'brick-yard', label: 'ورشة الطوب', x: -13, z: 2, w: 7.4, d: 6.6, kind: 'workshop', labelX: -13, labelZ: -2.4 },
  { id: 'weaving-hall', label: 'ورشة النسيج', x: -24.4, z: -13.5, w: 6.8, d: 8.2, kind: 'workshop', labelX: -25.2, labelZ: -20.0 },
  { id: 'governor-office', label: 'مكتب الحاكم', x: -17.8, z: -13.5, w: 5.8, d: 7.4, kind: 'office', labelX: -9.2, labelZ: -13.8 },
  { id: 'state-granary', label: 'مخازن الغلال', x: 5, z: -14.2, w: 11.6, d: 9.2, kind: 'granary', labelX: 5, labelZ: -20.8 },
  { id: 'official-villa', label: 'دار الأعيان', x: 7.5, z: 23.0, w: 10.4, d: 7.6, kind: 'wealthy-estate' },
  { id: 'noble-estate', label: 'قصر النبلاء', x: 22.5, z: 23.4, w: 14.2, d: 8.4, kind: 'wealthy-estate' },
  { id: 'royal-palace', label: 'القصر الملكي', x: 24.5, z: -1, w: 14.8, d: 14.2, kind: 'palace' },
  { id: 'return-gate', label: 'بوابة العودة', x: 0, z: -30, w: 9.2, d: 2.2, kind: 'gate', labelX: 0, labelZ: -25.8 },
]

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

export function projectKingdomPoint(x: number, z: number): { x: number; z: number } {
  return {
    x: clamp01((x - KINGDOM_BOUNDS.minX) / (KINGDOM_BOUNDS.maxX - KINGDOM_BOUNDS.minX)),
    z: clamp01((z - KINGDOM_BOUNDS.minZ) / (KINGDOM_BOUNDS.maxZ - KINGDOM_BOUNDS.minZ)),
  }
}

export function projectKingdomRect(x: number, z: number, w: number, d: number): {
  x: number
  y: number
  width: number
  height: number
} {
  const spanX = KINGDOM_BOUNDS.maxX - KINGDOM_BOUNDS.minX
  const spanZ = KINGDOM_BOUNDS.maxZ - KINGDOM_BOUNDS.minZ
  const left = ((x - w * 0.5 - KINGDOM_BOUNDS.minX) / spanX) * 100
  const top = ((z - d * 0.5 - KINGDOM_BOUNDS.minZ) / spanZ) * 100
  return {
    x: Number(left.toFixed(2)),
    y: Number(top.toFixed(2)),
    width: Number(((w / spanX) * 100).toFixed(2)),
    height: Number(((d / spanZ) * 100).toFixed(2)),
  }
}

export function resolveKingdomZone(x: number, z: number): string {
  if (z < -24 && Math.abs(x) < 10) return 'بوابة العودة إلى الأرشيف'
  if (x > 13 && z < 8) return 'القصر الملكي وساحة الحكم'
  if (x > 11 && z >= 8) return 'ساحة الفرعون وقصور النبلاء'
  if (x >= -6 && x <= 13 && z < -6) return 'مخازن الغلال والإدارة المركزية'
  if (x >= -6 && x <= 13 && z >= -6 && z <= 10) return 'ساحة الوزير والإدارة'
  if (x < -12 && z < -8) return 'مكتب الحاكم وورشة النسيج'
  if (x < -6 && z >= -8 && z <= 11) return 'حي الحرفيين وورشة الطوب'
  if (z > 14 && x < -12) return 'البيوت البسيطة ومساكن العمال'
  if (z > 14 && x >= -12 && x <= 3) return 'مساكن الموظفين والحرفيين'
  if (z > 14 && x > 3) return 'أحياء الأعيان وكبار المسؤولين'
  return 'الطريق الملكي وسط المدينة'
}
