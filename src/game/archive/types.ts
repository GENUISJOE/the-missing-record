import * as THREE from 'three'

export type CameraMode = 'first' | 'third'
export type EvidenceId = 'record-fragment' | 'royal-seal' | 'missing-cartouche'

export type EvidenceRecord = {
  id: EvidenceId
  title: string
  location: string
  description: string
  clue: string
  fictionalNote: string
  position: THREE.Vector3
}

export const EVIDENCE: EvidenceRecord[] = [
  {
    id: 'record-fragment',
    title: 'السجل الناقص',
    location: 'منصة الأدلة المركزية',
    description: 'يستقر لوح من البازلت المشقوق أسفل خرطوش ذهبي مختوم. وقد أُزيل سطره الأخير عمدًا، ليترك مدخلًا أرشيفيًا متخيّلًا دون خاتمة.',
    clue: 'يشير السطر المفقود إلى ثلاث وجهات: الأرض، والاقتصاد، والمملكة.',
    fictionalNote: 'قطعة تحقيق متخيّلة — وليست اكتشافًا تاريخيًا حقيقيًا.',
    position: new THREE.Vector3(0, 3.55, -1.2),
  },
  {
    id: 'royal-seal',
    title: 'الختم الملكي المنقول',
    location: 'ساحة التماثيل',
    description: 'وُضع ختم من اللازورد والبرونز مقلوبًا على وجهه بجانب التمثالين الجالسين. ويحمل ظهره نمط الخرطوش المكسور نفسه الموجود على لوح المنصة.',
    clue: 'فُهرس الختم لموكب ملكي لم يصل قط إلى مدخل الأرشيف.',
    fictionalNote: 'قطعة تحقيق متخيّلة — تاريخها ينتمي إلى هذه اللعبة وحدها.',
    position: new THREE.Vector3(-10.8, 1.55, -0.45),
  },
  {
    id: 'missing-cartouche',
    title: 'الخرطوش المفقود',
    location: 'قاعة النقوش الهيروغليفية',
    description: 'يقطع تجويف ضحل شريطًا متواصلًا من النقوش البارزة. وتصف الرموز المحيطة اسمًا غائبًا دون أن تشير إلى شخصية تاريخية حقيقية.',
    clue: 'يحاذي التجويف الفارغ البوابات الثلاث المختومة في أقصى القاعة.',
    fictionalNote: 'قطعة تحقيق متخيّلة — وليست ترجمة لنقش أثري حقيقي.',
    position: new THREE.Vector3(20.9, 5.1, -2.4),
  },
]

export const GLYPH_SEQUENCE = ['eye', 'reed', 'ankh', 'bird', 'lotus', 'sun', 'reed', 'eye', 'bird', 'ankh', 'lotus', 'sun'] as const
export type GlyphKind = (typeof GLYPH_SEQUENCE)[number]

// The procedural explorer is authored facing -Z. Keep the logical player heading independent
// from the visual's local forward axis so future GLBs can be normalized at load time as well.
export const EXPLORER_LOCAL_FORWARD_OFFSET = Math.PI

export type ArchiveOptions = {
  initialCollected: EvidenceId[]
  onCharacterStatus?: (status: string) => void
  onAudioEvent?: (event: 'jump' | 'land') => void
}

export type ExplorerState = 'idle' | 'walk' | 'run' | 'jump'

export type BoxCollider = {
  x: number
  z: number
  hx: number
  hz: number
  cos: number
  sin: number
}

export const PLAYER_COLLISION_RADIUS = 0.38
export const ARCHIVE_ROOM_BOUNDS = { minX: -21.3, maxX: 21.3, minZ: -12.6, maxZ: 13.1 } as const
export const AMENHOTEP_STATUE_HEIGHT = 4.8
// Local forward after normalizeStatueTemplate() is -Z, which maps to (-sin(yaw), 0, -cos(yaw)).
// Both statues stand parallel along x = -12.2 and face straight East (+X) into the central hall.
export const STATUE_COURT_YAW = -Math.PI / 2
