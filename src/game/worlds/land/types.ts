import * as THREE from 'three'
import type { BoxCollider } from '../../archive/types'
import { LAND_EVIDENCE_ID } from '../land-progress'
import type { WorldEvidenceRecord } from '../types'

export type LandPlaque = {
  id: string
  title: string
  subtitle: string
  location: string
  fact: string
  reference: string
  position: THREE.Vector3
  radius?: number
}

export type FloorRegion = {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  yStart: number
  yEnd?: number
  axis?: 'x' | 'z'
  minCurrentY?: number
  maxCurrentY?: number
  priority?: number
}

export type LandBuildContext = {
  add: (obj: THREE.Object3D, castShadow?: boolean, receiveShadow?: boolean) => void
  addCollider: (x: number, z: number, hx: number, hz: number, options?: { minY?: number; maxY?: number; rotationY?: number }) => BoxCollider
  addFloor: (region: FloorRegion) => void
  addPlaque: (plaque: LandPlaque) => void
}

export const LAND_CLUE_IDS = ['land-clue-bridge', 'land-clue-marsh', 'land-clue-stela'] as const
export type LandClueId = (typeof LAND_CLUE_IDS)[number]

export const LAND_CLUES: ReadonlyArray<WorldEvidenceRecord> = [
  {
    id: 'land-clue-bridge',
    title: 'حجر المعبر الشمالي',
    location: 'حقل القصب · الجسر الغربي',
    description: 'حجر منقوش بعبارة إرشادية متخيّلة تذكر أن ما فُقد من السجل عبر مياه الهدوء نحو الممرات الشرقية للبردي.',
    clue: 'تُشير العلامة الأولى إلى البحث قرب قنوات القصب الشرقية المتفرعة عن الجسر.',
    fictionalNote: 'هذا الدليل الحجري عنصر سردي متخيّل لبدء مهمة اللعبة في حقل القصب، وليس أثرًا تاريخيًا حقيقيًا.',
    discovery: {
      explanation: 'تبدأ عند هذا المعبر مهمة البحث عن البردية المفقودة داخل حقل القصب. آمن المصري القديم بأن حقل القصب (يارو) هو عالم السلام والوفرة لمن اجتاز الحساب، بينما يمثّل هذا النقش دليلًا قصصيًا متخيّلًا يوجّه خطواتك داخل المرحلة.',
      terms: [
        { term: 'حقل القصب (يارو)', definition: 'تصوّر مصري قديم للحياة الأبدية السعيدة المليئة بالماء والزرع.' },
        { term: 'دليل استكشاف', definition: 'علامة سردية داخل اللعبة تساعد على تتبّع الحجرة المخفية.' },
      ],
      significance: 'يربط هذا الدليل بين معتقدات المصريين القدماء في الحياة بعد الموت وبين مسار البحث القصصي داخل حقل القصب.',
      reference: 'الوحدة الثانية — عقيدة البعث والخلود والحساب في مصر القديمة (الكتاب المدرسي للدراسات الاجتماعية).',
      fictionalNote: 'هذا الدليل الحجري عنصر سردي متخيّل لبدء مهمة اللعبة، وليس قطعة أثرية حقيقية.',
    },
    archive: {
      intro: 'دليل المرحلة الأول داخل حقل القصب؛ يطلق المهمة الوحيدة في عالم الأرض ويوجهك نحو قنوات البردي الشرقية.',
      sections: [
        {
          heading: 'الدلالة التعليمية',
          body: 'تصوّر المصريون القدماء العالم الآخر السعيد في صورة حقول خضراء وخصبة تتوافر فيها المياه والنباتات، وسمّوه حقل القصب.',
        },
        {
          heading: 'التمييز القصصي',
          body: 'الحجر المنقوش وقصة تتبّع البردية عناصر متخيّلة خاصة باللعبة لتنظيم الاستكشاف دون افتراض وجود هذه القطعة أثريًا.',
        },
      ],
      terms: [{ term: 'حقل القصب', definition: 'موطن النعيم الأبدي في العقيدة المصرية القديمة لمن نجح في الحساب.' }],
      significance: 'يمهد لاكتشاف بقية الأدلة والوصول إلى المقصورة المخفية.',
      reference: 'الكتاب المدرسي للدراسات الاجتماعية — الحياة الدينية في مصر الفرعونية.',
      textbookFacts: 'اعتقاد المصري القديم في البعث والخلود، والحساب بعد الموت، وحياة النعيم الأبدي.',
      fictionalElements: 'حجر المعبر الشمالي ونقشه الإرشادي ومسار المهمة المتخيّلة.',
    },
    position: new THREE.Vector3(-10, 0.25, -249),
  },
  {
    id: 'land-clue-marsh',
    title: 'نقش قناة القصب',
    location: 'حقل القصب · القناة الشرقية',
    description: 'لوح حجري نصف مغمور قرب ضفة القصب الشرقية، يشير إلى حجر غائر عند الصف الشمالي قبل الجرف.',
    clue: 'اتجه نحو الغرب الشمالي بين أشجار النخيل المنخفضة لتجد الشاهد الثالث.',
    fictionalNote: 'نقش قصصي متخيّل داخل عالم اللعبة، لا يمثل نصًا أثريًا حقيقيًا.',
    discovery: {
      explanation: 'يبيّن هذا الدليل الثاني أن الطريق إلى المخبأ لا يتبع الممرات المرصوفة فحسب، بل يمرّ بموازاة المجاري المائية الضحلة بين سيقان البردي نحو الشمال الغربي ثم الجرف الأقصى.',
      terms: [
        { term: 'نبات البردي', definition: 'نبات مائي نما بكثافة في مستنقعات مصر القديمة وصُنعت من أليافه أوراق البردي.' },
      ],
      significance: 'يقودك الدليل نحو الموقع الدقيق للشاهد الثالث الذي يكشف مدخل الحجرة المخفية.',
      reference: 'الكتاب المدرسي للدراسات الاجتماعية — استخدام المصريين القدماء لنبات البردي والمعتقدات الدينية.',
      fictionalNote: 'لوح قناة القصب ومحتواه التوجيهي عنصران متخيّلان للعبة.',
    },
    archive: {
      intro: 'الدليل الثاني في مهمة البردية المفقودة داخل حقل القصب.',
      sections: [
        {
          heading: 'استثمار البيئة الطبيعية',
          body: 'ارتبط البردي في مصر القديمة بالبيئة النيلية والمستنقعات الخصبة، كما ارتبط بالكتابة وحفظ النصوص على لفائف البردي.',
        },
      ],
      terms: [{ term: 'لفائف البردي', definition: 'وثائق مصرية قديمة صُنعت من شرائح سيقان نبات البردي.' }],
      significance: 'يرشد اللاعب من الضفة الشرقية إلى الشاهد الحجري الشمالي.',
      reference: 'الكتاب المدرسي للدراسات الاجتماعية — المصادر المكتوبة (البرديات) والحياة الدينية.',
      textbookFacts: 'صناعة البرديات من نبات البردي وتقديس البيئة الخصبة في تصور العالم الآخر.',
      fictionalElements: 'موقع اللوح عند القناة الشرقية وتوجيهه السردي نحو الشاهد الثالث.',
    },
    position: new THREE.Vector3(16, 0.2, -267),
  },
  {
    id: 'land-clue-stela',
    title: 'شاهد الجرف الغائر',
    location: 'حقل القصب · الشمال الغربي',
    description: 'شاهد صغير نصف مخفي بين القصب، يوضح أن مدخل الحجرة الحجرية المخفية يقع خلف ستار كثيف من نبات البردي عند أقصى الشمال الشرقي.',
    clue: 'ابحث خلف سيقان البردي الكثيفة عند الجرف الشمالي الشرقي (قرب x = +18) لتدخل الحجرة المخفية.',
    fictionalNote: 'هذا الشاهد وإحداثيات المخبأ عناصر متخيّلة للعبة، وليست دليلًا أثريًا حقيقيًا.',
    discovery: {
      explanation: 'يكشف هذا الدليل الأخير موقع المدخل المستور بالنباتات عند الجرف الشمالي الشرقي لحقل القصب. ادخل بين سيقان البردي في تلك النقطة لتصل إلى الحجرة الحجرية التي تحفظ البردية المفقودة.',
      terms: [
        { term: 'الشاهد التذكاري', definition: 'لوح حجري رأسي يُنقش عليه نص أو علامة في العمارة المصرية القديمة.' },
      ],
      significance: 'يكمل الصورة التوجيهية للأدلة الثلاثة ويكشف موضع الحجرة المخفية بدون علامات مضيئة.',
      reference: 'الكتاب المدرسي للدراسات الاجتماعية — النقوش والعمارة الجنائزية والمعتقدات الدينية.',
      fictionalNote: 'موقع الحجرة المخفية ومحتواها السردي عناصر خيالية صُممت لإتمام لغز اللعبة.',
    },
    archive: {
      intro: 'الدليل الثالث والأخير الذي يحدد موضع الحجرة المخفية خلف نباتات البردي في أقصى الشمال الشرقي.',
      sections: [
        {
          heading: 'الوصول إلى الحجرة المخفية',
          body: 'بربط الأدلة الثلاثة يتضح أن المدخل يقع خلف ستار القصب على الجرف الشمالي الشرقي، وأن طريق العودة السريع سيُفتح فور العثور على البردية.',
        },
      ],
      terms: [{ term: 'المقاصير الحجرية', definition: 'حجرات مشيدة بالحجر لحفظ القرابين والوثائق المقدسة.' }],
      significance: 'يتيح للاعب تحديد المخبأ بالاستكشاف والاستنتاج.',
      reference: 'الكتاب المدرسي للدراسات الاجتماعية.',
      textbookFacts: 'استخدام الشواهد الحجرية وتصورات العالم الآخر في مصر القديمة.',
      fictionalElements: 'مخبأ البردية المفقودة وإشارات الشاهد المتخيّل.',
    },
    position: new THREE.Vector3(-14, 0.25, -285),
  },
]

export const LAND_EVIDENCE_RECORD: WorldEvidenceRecord = {
  id: LAND_EVIDENCE_ID,
  title: 'البردية المفقودة',
  location: 'الحجرة المخفية · حقل القصب',
  description: 'لفافة بردي متخيّلة حُفظت في حجرة مستورة بأقصى حقل القصب، وتستعيد الجزء الناقص من السجل التاريخي في قاعة الأرشيف.',
  clue: 'عُثر على البردية المفقودة وأصبحت في حوزتك! عُد مباشرة إلى قاعة الأرشيف لاستكمال السجل التاريخي دون تسليمها لأي شخصية.',
  fictionalNote: 'قرينة تحقيق متخيّلة — تنتمي إلى عالم اللعبة وحده وليست أثرًا تاريخيًا حقيقيًا.',
  discovery: {
    explanation: 'عُثر داخل الحجرة المستورة على البردية المفقودة، وهي وثيقة متخيّلة من عالم اللعبة تكمّل الفجوة الموجودة في السجل الحجري بقاعة الأرشيف. من الناحية التاريخية الحقيقية، استعمل المصريون القدماء أوراق البردي المصنوعة من ألياف نبات البردي في تدوين المعارف والنصوص الدينية والعلمية.',
    terms: [
      { term: 'البرديات', definition: 'وثائق مكتوبة على صفائح مصنوعة من ألياف نبات البردي في مصر القديمة.' },
      { term: 'البردية المفقودة', definition: 'عنصر قصصي متخيّل يُعيد وصل الجزء الناقص من السجل في قاعة الأرشيف.' },
    ],
    significance: 'تُختتم بها مهمة الأرض الوحيدة وتُستعاد من خلالها وحدة السجل التاريخي في الأرشيف، مع تمييز واضح بين الحقائق الموثّقة وعناصر القصة.',
    reference: 'الوحدة الأولى (مصادر دراسة الحضارات — البرديات، ص 17) والوحدة الثانية (الحياة الدينية والبعث والخلود).',
    fictionalNote: 'البردية المفقودة والحجرة المخفية في حقل القصب عناصر قصصية متخيّلة وليست أثرًا تاريخيًا حقيقيًا.',
  },
  archive: {
    intro: 'تم العثور على البردية المفقودة في الحجرة المستورة بحقل القصب وربطها بالسجل الناقص في قاعة الأرشيف.',
    sections: [
      {
        heading: 'قيمة البرديات تاريخيًا',
        body: 'يوضّح الكتاب المدرسي أن البرديات المصنوعة من ألياف نبات البردي تُعد من أهم المصادر المكتوبة التي حفظت علوم المصريين القدماء ومعتقداتهم.',
      },
      {
        heading: 'حدود التمييز القصصي',
        body: 'المخبأ الحجري والبردية المفقودة وعملية استكمال السجل الناقص عناصر مصممة لسرد اللعبة، ولا تمثل اكتشافًا أثريًا حقيقيًا.',
      },
    ],
    terms: [
      { term: 'البردية المفقودة', definition: 'وثيقة اللغز الختامية في عالم الأرض، ليست أثرًا تاريخيًا حقيقيًا.' },
      { term: 'نبات البردي', definition: 'النبات النيلي الذي صُنعت منه البرديات في مصر القديمة.' },
    ],
    significance: 'تؤكد تكامل المصادر المكتوبة (النقوش والبرديات) وفهم معتقدات الآخرة في مصر القديمة.',
    reference: 'الوحدة الأولى، الدرس الثاني (ص 17) والوحدة الثانية (الحياة الدينية).',
    textbookFacts: 'صناعة البرديات من ألياف نبات البردي وأهميتها في تدوين الحضارة المصرية، واعتقاد المصريين القدماء في الحساب وحقل القصب.',
    textbookLimitation: 'قصة البردية المفقودة والحجرة المستورة مخصّصة لعالم اللعبة فقط.',
    fictionalElements: 'البردية المفقودة والحجرة المخفية وطريق العودة المباشر واستكمال السجل في المنصة المركزية.',
  },
  position: new THREE.Vector3(18, 1.15, -311),
}

export type AssessorIconography = 'human' | 'jackal' | 'hawk' | 'ibis' | 'ram' | 'uraeus'

/**
 * Source attribution for the 42 Assessors of Ma'at data below.
 *
 * Manuscript: Papyrus of Maiherperi (mid-Eighteenth Dynasty).
 * Text: Book of the Dead, Chapter 125B (Declarations of Innocence / "Negative Confession").
 * Source: UCL Digital Egypt for Universities (bd125b.html).
 *
 * IMPORTANT: Other Book of the Dead manuscripts (e.g., Papyrus of Nu, Papyrus of Ani)
 * can differ in sequence, wording, associated places, and number of declarations.
 * This list follows the Papyrus of Maiherperi witness specifically and must not be
 * treated as the only valid ancient Egyptian manuscript tradition.
 *
 * Note on `associatedPlace`: replaces the earlier `nome` property because many entries
 * refer to sanctuaries, mythical/cosmic locations, shrines, or towns rather than
 * administrative Egyptian nomes.
 */
export const ASSESSORS_OF_MAAT_SOURCE = {
  manuscript: 'Papyrus of Maiherperi',
  date: 'mid-Eighteenth Dynasty',
  text: 'Book of the Dead, Chapter 125B',
  source: 'UCL Digital Egypt for Universities',
  url: 'https://www.ucl.ac.uk/museums-static/digitalegypt/literature/religious/bd125b.html',
  variationNote: 'Other Book of the Dead manuscripts can differ in sequence, wording, associated places, and number of declarations.',
} as const

export type AssessorRecord = {
  index: number
  id: string
  name: string
  associatedPlace: string
  sourceTransliteration: string
  englishGloss: string
  manuscript: typeof ASSESSORS_OF_MAAT_SOURCE.manuscript
  iconography: AssessorIconography
}

// تتبع هذه القائمة شاهد بردية مايحربري (منتصف الأسرة الثامنة عشرة)، الفصل 125ب من كتاب الموتى،
// وفق تفريغ UCL Digital Egypt. وتختلف مخطوطات كتاب الموتى الأخرى في الترتيب والصياغة والأماكن المرتبطة وعدد الإقرارات.
export const ASSESSORS_OF_MAAT: ReadonlyArray<AssessorRecord> = [
  { index: 1, id: 'Assessor_01', name: 'واسع الخطوة', associatedPlace: 'أون (إيونو / هليوبوليس)', sourceTransliteration: 'i.wsx nmt m iwnw', englishGloss: 'Broad of step / far-strider; Iunu (Heliopolis)', manuscript: 'Papyrus of Maiherperi', iconography: 'human' },
  { index: 2, id: 'Assessor_02', name: 'محتضن اللهب', associatedPlace: 'خري-عحا', sourceTransliteration: 'i.Hpt sDt prt m Xr-aHA', englishGloss: 'Flame-embracer; Kheraha', manuscript: 'Papyrus of Maiherperi', iconography: 'uraeus' },
  { index: 3, id: 'Assessor_03', name: 'ذو الأنف (المنقار)', associatedPlace: 'خمنو (الأشمونين)', sourceTransliteration: 'i.fndy pr m xmnw', englishGloss: 'Beaked / nosey one; Khemenu (Hermopolis)', manuscript: 'Papyrus of Maiherperi', iconography: 'ibis' },
  { index: 4, id: 'Assessor_04', name: 'مبتلع الظلال', associatedPlace: 'الكهف (قرت)', sourceTransliteration: 'i.am-Swt pr m qrt', englishGloss: 'Swallower of shades; the cavern (Qeret)', manuscript: 'Papyrus of Maiherperi', iconography: 'jackal' },
  { index: 5, id: 'Assessor_05', name: 'مريع الوجه', associatedPlace: 'را-ستاو', sourceTransliteration: 'i.nHA-Hr pr m r-sTAw', englishGloss: 'Terrible / flaming-faced one; Rosetjau', manuscript: 'Papyrus of Maiherperi', iconography: 'ram' },
  { index: 6, id: 'Assessor_06', name: 'روتي (الأسدان)', associatedPlace: 'السماء', sourceTransliteration: 'i.rwty pr m pt', englishGloss: 'Double Lion (Ruty); the sky', manuscript: 'Papyrus of Maiherperi', iconography: 'hawk' },
  { index: 7, id: 'Assessor_07', name: 'ذي العينين كالسكاكين (الناريتين)', associatedPlace: 'خم (أوسيم / ليتوبوليس)', sourceTransliteration: 'i.irty.fy-m-ds pr m xm', englishGloss: 'Fiery-eyed / eyes-of-knives; Khem (Letopolis)', manuscript: 'Papyrus of Maiherperi', iconography: 'uraeus' },
  { index: 8, id: 'Assessor_08', name: 'الملتهب', associatedPlace: 'ختخت', sourceTransliteration: 'i.nbi pr m xtxt', englishGloss: 'Flaming one; Khetkhet', manuscript: 'Papyrus of Maiherperi', iconography: 'human' },
  { index: 9, id: 'Assessor_09', name: 'كاسر العظام', associatedPlace: 'حنن-نسوت (إهناسيا)', sourceTransliteration: 'i.sd-qsw pr m Hnn-nswt', englishGloss: 'Breaker of bones; Henennesut (Heracleopolis)', manuscript: 'Papyrus of Maiherperi', iconography: 'jackal' },
  { index: 10, id: 'Assessor_10', name: 'قاذف اللهب', associatedPlace: 'حت-كا-بتاح (منف)', sourceTransliteration: 'i.wd-nsr pr m Hwt-kA-ptH', englishGloss: 'Fire-caster / flame-thrower; Hutkaptah (Memphis)', manuscript: 'Papyrus of Maiherperi', iconography: 'human' },
  { index: 11, id: 'Assessor_11', name: 'ساكن الكهف', associatedPlace: 'الغرب (إمنتت)', sourceTransliteration: 'i.qrrty pr m imnt', englishGloss: 'Cavern-dweller; the West (Imentet)', manuscript: 'Papyrus of Maiherperi', iconography: 'ram' },
  { index: 12, id: 'Assessor_12', name: 'أبيض الأسنان', associatedPlace: 'تا-شي (الفيوم)', sourceTransliteration: 'i.HD-ibHw pr m tA-S', englishGloss: 'White-of-teeth; Ta-She (Faiyum)', manuscript: 'Papyrus of Maiherperi', iconography: 'jackal' },
  { index: 13, id: 'Assessor_13', name: 'آكل الدم', associatedPlace: 'المذبح (نمت)', sourceTransliteration: 'i.wnm-snf pr m nmt', englishGloss: 'Blood-eater; the slaughterhouse (nmt)', manuscript: 'Papyrus of Maiherperi', iconography: 'hawk' },
  { index: 14, id: 'Assessor_14', name: 'آكل الأحشاء', associatedPlace: 'مجلس الثلاثين (معبايت)', sourceTransliteration: 'i.wnm-bskw pr m mabAyt', englishGloss: 'Entrails-eater; the court of thirty (mabAyt)', manuscript: 'Papyrus of Maiherperi', iconography: 'uraeus' },
  { index: 15, id: 'Assessor_15', name: 'رب الحق (ماعت)', associatedPlace: 'معاتي (الحقّين)', sourceTransliteration: 'i.nb-mAat pr m mAaty', englishGloss: 'Lord of truth; the Two Truths (Maaty)', manuscript: 'Papyrus of Maiherperi', iconography: 'human' },
  { index: 16, id: 'Assessor_16', name: 'الجوّال (تنيمي)', associatedPlace: 'باست (تل بسطة / بوباستيس)', sourceTransliteration: 'i.tnmy pr m bAst', englishGloss: 'Wanderer; Bast (Bubastis)', manuscript: 'Papyrus of Maiherperi', iconography: 'ibis' },
  { index: 17, id: 'Assessor_17', name: 'الشاحب', associatedPlace: 'أون (إيونو)', sourceTransliteration: 'i.aAdy pr m iwnw', englishGloss: 'Pale one (aAdy); Iunu (Heliopolis)', manuscript: 'Papyrus of Maiherperi', iconography: 'human' },
  { index: 18, id: 'Assessor_18', name: 'دودو', associatedPlace: 'عنجتي (بوزيريس)', sourceTransliteration: 'i.dwdw pr m andty', englishGloss: 'Dwdw (epithet translated variously); Andjety (Busiris)', manuscript: 'Papyrus of Maiherperi', iconography: 'uraeus' },
  { index: 19, id: 'Assessor_19', name: 'وأممتي', associatedPlace: 'خبت', sourceTransliteration: 'i.wAmmty pr m xbt', englishGloss: 'Wamemty (uncertain epithet); Khebet (tribunal / place of execution)', manuscript: 'Papyrus of Maiherperi', iconography: 'hawk' },
  { index: 20, id: 'Assessor_20', name: 'رائي ما يجلبه', associatedPlace: 'بر-مين (أخميم)', sourceTransliteration: 'i.mAA-int.f pr m pr-mnw', englishGloss: 'He who sees what he brings; Per-Min (Akhmim)', manuscript: 'Papyrus of Maiherperi', iconography: 'ibis' },
  { index: 21, id: 'Assessor_21', name: 'رئيس العظماء', associatedPlace: 'إيمت (إيمو)', sourceTransliteration: 'i.Hry wrw pr m iAmt', englishGloss: 'Chief of the great ones; Iamet (Imu)', manuscript: 'Papyrus of Maiherperi', iconography: 'ram' },
  { index: 22, id: 'Assessor_22', name: 'القالِب (خيمي)', associatedPlace: 'المكان العظيم (ست-ورت)', sourceTransliteration: 'i.xmy pr m st-wrt', englishGloss: 'Overturner (xmy); the Great Place (st-wrt)', manuscript: 'Papyrus of Maiherperi', iconography: 'human' },
  { index: 23, id: 'Assessor_23', name: 'مثير الضجيج (سد-خرو)', associatedPlace: 'وريت', sourceTransliteration: 'i.sd-xrw pr m wryt', englishGloss: 'Raiser of discord / controller of speech; Weryt', manuscript: 'Papyrus of Maiherperi', iconography: 'jackal' },
  { index: 24, id: 'Assessor_24', name: 'الطفل', associatedPlace: 'حقا-عنج', sourceTransliteration: 'i.nxn pr m hqa-and', englishGloss: 'Child; Heqa-andj', manuscript: 'Papyrus of Maiherperi', iconography: 'human' },
  { index: 25, id: 'Assessor_25', name: 'مبشّر الصوت (سر-خرو)', associatedPlace: 'ونسي', sourceTransliteration: 'i.sr-xrw pr m wnsy', englishGloss: 'Foreteller / orderer of speech; Wensy', manuscript: 'Papyrus of Maiherperi', iconography: 'ibis' },
  { index: 26, id: 'Assessor_26', name: 'باستي', associatedPlace: 'شتايت (المقدس الخفي)', sourceTransliteration: 'i.bAsty pr m StAyt', englishGloss: 'Basty (one of Bast); the sanctuary / secret place (StAyt)', manuscript: 'Papyrus of Maiherperi', iconography: 'hawk' },
  { index: 27, id: 'Assessor_27', name: 'وجهه خلفه', associatedPlace: 'تبحِت (الكهف)', sourceTransliteration: 'i.Hr.f-HA.f pr m tpHt', englishGloss: 'Face-behind-him; the cavern (tpHt)', manuscript: 'Papyrus of Maiherperi', iconography: 'ram' },
  { index: 28, id: 'Assessor_28', name: 'حارق القدمين (تا-ردوي)', associatedPlace: 'إخّو (الغسق / الظلام)', sourceTransliteration: 'i.tA-rdwy pr m ixxw', englishGloss: 'Scorch-legged / hot-footed one; the twilight (ixxw)', manuscript: 'Papyrus of Maiherperi', iconography: 'uraeus' },
  { index: 29, id: 'Assessor_29', name: 'كنمتي', associatedPlace: 'كنمت', sourceTransliteration: 'i.knmty pr m knmt', englishGloss: 'Kenmety; Kenmet', manuscript: 'Papyrus of Maiherperi', iconography: 'human' },
  { index: 30, id: 'Assessor_30', name: 'جالب قربانه (إن-حتبف)', associatedPlace: 'ساو (صا الحجر / سايس)', sourceTransliteration: 'i.in-Htp.f pr m sAw', englishGloss: 'Bringer of his offering; Sais (sAw)', manuscript: 'Papyrus of Maiherperi', iconography: 'hawk' },
  { index: 31, id: 'Assessor_31', name: 'رب الوجوه', associatedPlace: 'دنفت (نجفت)', sourceTransliteration: 'i.nb-Hrw pr m dnft', englishGloss: 'Lord of faces; Nedjfet / Dnefet', manuscript: 'Papyrus of Maiherperi', iconography: 'ram' },
  { index: 32, id: 'Assessor_32', name: 'سخري', associatedPlace: 'تونت', sourceTransliteration: 'i.sxry pr m Twnt', englishGloss: 'sxry (uncertain epithet; cf. accuser); Tjunet', manuscript: 'Papyrus of Maiherperi', iconography: 'ibis' },
  { index: 33, id: 'Assessor_33', name: 'ذو القرنين (عبوي)', associatedPlace: 'ساوتي (أسيوط)', sourceTransliteration: 'i.abwy pr m sAwty', englishGloss: 'Two-horned one (abwy); Sauty (Asyut)', manuscript: 'Papyrus of Maiherperi', iconography: 'human' },
  { index: 34, id: 'Assessor_34', name: 'نفرتم', associatedPlace: 'حت-كا-بتاح (منف)', sourceTransliteration: 'i.nfr-tm pr m Hwt-kA-ptH', englishGloss: 'Nefertem; Hutkaptah (Memphis)', manuscript: 'Papyrus of Maiherperi', iconography: 'uraeus' },
  { index: 35, id: 'Assessor_35', name: 'تم-سب', associatedPlace: 'جدو (بوزيريس)', sourceTransliteration: 'i.tm-sp pr m ddw', englishGloss: 'Tem-sep; Djedu (Busiris)', manuscript: 'Papyrus of Maiherperi', iconography: 'jackal' },
  { index: 36, id: 'Assessor_36', name: 'العامل بما في قلبه', associatedPlace: 'تبو', sourceTransliteration: 'i.ir-m-ib.f pr m Tbw', englishGloss: 'He who acts by his heart / will; Tjebu', manuscript: 'Papyrus of Maiherperi', iconography: 'human' },
  { index: 37, id: 'Assessor_37', name: 'إيحي (المائي)', associatedPlace: 'نو (نون)', sourceTransliteration: 'i.ihy pr m nw', englishGloss: 'Ihy / watery one; Nu (Nun)', manuscript: 'Papyrus of Maiherperi', iconography: 'hawk' },
  { index: 38, id: 'Assessor_38', name: 'نور الرعية (الناس)', associatedPlace: 'ونّف (كيانه)', sourceTransliteration: 'i.HD-rxyt pr m wnn.f', englishGloss: 'Light of the people; his being (wnn.f)', manuscript: 'Papyrus of Maiherperi', iconography: 'ibis' },
  { index: 39, id: 'Assessor_39', name: 'مقرِن الخير (نحبت-نفرت)', associatedPlace: 'جم', sourceTransliteration: 'i.nHbt-nfrt pr m gm', englishGloss: 'Yoker of good / good-necked one; Gem', manuscript: 'Papyrus of Maiherperi', iconography: 'ram' },
  { index: 40, id: 'Assessor_40', name: 'نحب-كاو', associatedPlace: 'المدينة (نيوت)', sourceTransliteration: 'i.nHb-kAw pr m niwt', englishGloss: 'Nehebkau; the town (niwt)', manuscript: 'Papyrus of Maiherperi', iconography: 'human' },
  { index: 41, id: 'Assessor_41', name: 'مقدّس الرأس', associatedPlace: 'المدينة (نيوت)', sourceTransliteration: 'i.Dsr-tp pr m niwt', englishGloss: 'Sacred / distinct of head; the town (niwt)', manuscript: 'Papyrus of Maiherperi', iconography: 'uraeus' },
  { index: 42, id: 'Assessor_42', name: 'جالب ملء ذراعه', associatedPlace: 'المدينة (نيوت)', sourceTransliteration: 'i.inn-a.f pr m niwt', englishGloss: 'Bringer of his armful; the town (niwt)', manuscript: 'Papyrus of Maiherperi', iconography: 'jackal' },
]

export type JudgmentFocus = 'overview' | 'assessors' | 'scale' | 'thoth' | 'door'

export type JudgmentOption = {
  id: string
  label: string
  correct: boolean
  feedback: string
}

export type JudgmentAnswer = { optionId: string; correct: boolean }
export type JudgmentAnswers = Record<string, JudgmentAnswer>

export type JudgmentStage = {
  id: string
  stepLabel: string
  title: string
  focus: JudgmentFocus
  historicalNote: string
  prompt: string
  nextButtonLabel: string
  options?: JudgmentOption[]
}

const JUDGMENT_STAGES: JudgmentStage[] = [
  {
    id: 'meaning',
    stepLabel: 'المرحلة 1 من 5 · معنى الحساب في العقيدة المصرية',
    title: 'قاعة ماعت — محكمة الميت الكبرى',
    focus: 'overview',
    historicalNote: 'آمن المصريون القدماء بأن الحياة الدنيا يعقبها حساب دقيق أمام محكمة إلهية برئاسة أوزوريس؛ لا يفرّق بين ملك ومواطن إلّا بصدق العمل والبعد عن الظلم.',
    prompt: 'تقف الآن في قلب قاعة الحساب أمام ميزان ماعت، وإلى جانبيك أنوبيس، ماعت، تحوت، عمّيت، وأوزوريس على عرشه. ما الهدف الأساسي من هذه المحاكمة؟',
    nextButtonLabel: 'استعراض القضاة الاثني وأربعين ←',
    options: [
      {
        id: 'moral-accountability',
        label: 'محاسبة الإنسان على أفعاله بالعدل والصدق، ليُنال النعيم الأبدي في حقل القصب لمن استقام قلبه.',
        correct: true,
        feedback: 'دقيق! ارتكزت عقيدة الحساب على المساءلة الأخلاقية والعدل الإلهي (ماعت) بوصفه شرط الخلود.',
      },
      {
        id: 'wealth-test',
        label: 'إحصاء ما دفنه المتوفى من ذهب ومجوهرات لتحديد رتبته في المقبرة.',
        correct: false,
        feedback: 'الثروة والمقتنيات لا تحدّد مصير المتوفى في الحساب؛ المعيار الوحيد هو نقاء القلب والصدق.',
      },
    ],
  },
  {
    id: 'assessors-42',
    stepLabel: 'المرحلة 2 من 5 · القضاة الـ ٤٢ وإعلان البراءة',
    title: 'أمام القضاة الـ ٤٢ في مشهد الحساب',
    focus: 'assessors',
    historicalNote: 'تظهر في بعض النصوص والمشاهد الجنائزية المصرية هيئة من ٤٢ قاضيًا تستمع إلى إقرار المتوفى. ويعرضهم هذا النموذج التعليمي موزعين على جانبي القاعة لأغراض بصرية، دون أن يعني ذلك أنهم يمثلون تقسيمًا جغرافيًا ثابتًا لمصر.',
    prompt: 'يتقدّم المتوفى نحو صفوف القضاة الـ ٤٢ وتحت رعاية الإلهة ماعت: ما الإقرار الذي يردّده قبل بدء وزن قلبه؟',
    nextButtonLabel: 'بدء وزن القلب مع أنوبيس ←',
    options: [
      {
        id: 'innocence',
        label: 'إعلان البراءة من السرقة والظلم والكذب وإيذاء الناس وتلويث النيل.',
        correct: true,
        feedback: 'صحيح! استمع القضاة الاثنان وأربعون لإقرار البراءة، فتُسلّم ماعت الأمر إلى أنوبيس ليبدأ الوزن.',
      },
      {
        id: 'deny-blame',
        label: 'التنصّل من الأفعال وإلقاء اللوم على الكتبة والكهنة.',
        correct: false,
        feedback: 'يرفض القضاة الـ ٤٢ أي تهرّب أو ادعاء باطل، ويظل الميزان مضطربًا حتى يُقال الصدق.',
      },
    ],
  },
  {
    id: 'anubis-weighing',
    stepLabel: 'المرحلة 3 من 5 · ميزان أنوبيس وريشة ماعت',
    title: 'وزن القلب (إب) أمام ريشة الحق (ماعت)',
    focus: 'scale',
    historicalNote: 'يضبط الإله أنوبيس كفّتي الميزان: يوضع قلب المتوفى في كفّة، وريشة الإلهة ماعت في الكفّة الأخرى، بينما تترقّب عمّيت النتيجة.',
    prompt: 'تتحرك كفتا الميزان الآن أمام عينيك بإشراف أنوبيس؛ ما الذي يحقّق تعادل القلب تمامًا مع ريشة ماعت؟',
    nextButtonLabel: 'تدوين النتيجة أمام تحوت وأوزوريس ←',
    options: [
      {
        id: 'maat-balance',
        label: 'الاستقامة والعدل والصدق في المعاملة (توازن القلب الخالي من الإثم مع ريشة ماعت).',
        correct: true,
        feedback: 'اتزن الميزان واستقر المؤشر في المنتصف! هدأت عمّيت وتساوت كفة القلب مع ريشة ماعت.',
      },
      {
        id: 'gold',
        label: 'وضع سبائك الذهب والأحجار الكريمة في كفة الريشة لإثقالها.',
        correct: false,
        feedback: 'مال الميزان نحو الأسفل وتأهّبت عمّيت! لا يُقاس الحق بالذهب بل بنقاء العمل.',
      },
      {
        id: 'power',
        label: 'استعمال القوة والنفوذ لإجبار الميزان على التوقف.',
        correct: false,
        feedback: 'القوة لا تُجدي أمام ميزان الحق (ماعت)؛ اختلّت الكفتان ومال الميزان.',
      },
    ],
  },
  {
    id: 'thoth-osiris',
    stepLabel: 'المرحلة 4 من 5 · تدوين تحوت وقضاء أوزوريس',
    title: 'تدوين السجل أمام تحوت وأوزوريس',
    focus: 'thoth',
    historicalNote: 'يُسجّل الإله تحوت (برأس أبو منجل ولوح الكتابة) نتيجة الوزن، ثم يترأس الإله أوزوريس المشهد ليُعلن الحكم النهائي.',
    prompt: 'بعد أن أعلن الميزان براءة المتوفى، كيف يكتمل الحكم الإلهي الرسمي داخل القاعة؟',
    nextButtonLabel: 'عرض نتيجة المحاكمة ←',
    options: [
      {
        id: 'thoth-osiris-pass',
        label: 'يدوّن تحوت براءة المتوفى في السجل السماوي، ويمنحه أوزوريس الإذن بدخول حقل القصب.',
        correct: true,
        feedback: 'صحيح! يُدوّن تحوت الشهادة في السجل السماوي تحت قضاء أوزوريس؛ انتقل الآن لحساب النتيجة النهائية.',
      },
      {
        id: 'ammit-passes',
        label: 'تتولّى عمّيت تدوين السجل وتفتح البوابة بمفردها.',
        correct: false,
        feedback: 'عمّيت كائن أسطوري يرمز للعقاب إن ثقل القلب بالشرور، وليست كاتبًا ولا قاضيًا.',
      },
    ],
  },
  {
    id: 'verdict-unlock',
    stepLabel: 'المرحلة 5 من 5 · نتيجة المحاكمة',
    title: 'نتيجة المحاكمة النهائية',
    focus: 'door',
    historicalNote: 'لا تُحتسب نتيجة المحاكمة ولا تُفتح بوابة حقل القصب قبل الإجابة عن جميع القرارات الأربعة.',
    prompt: 'أكمل القرارات الأربعة لمعرفة نتيجة المحاكمة. بوابة حقل القصب ما زالت مغلقة.',
    nextButtonLabel: 'إغلاق المحاكمة',
  },
]

export const JUDGMENT_CHALLENGE: {
  title: string
  prompt: string
  reconstructionNote: string
  options: JudgmentOption[]
  stages: JudgmentStage[]
} = {
  title: 'محاكمة الميت — ميزان ماعت',
  prompt: JUDGMENT_STAGES[2].prompt,
  reconstructionNote: 'إعادة بناء تعليمية تفاعلية لتجسيد مراحل محاكمة الميت كما وردت في المعتقدات المصرية القديمة، وليست مبنًى تاريخيًا موحّدًا.',
  options: JUDGMENT_STAGES[2].options!,
  stages: JUDGMENT_STAGES,
}

export function computeLandFloorHeight(regions: readonly FloorRegion[], x: number, z: number, currentY: number): number {
  let bestY = 0
  let bestPriority = Number.NEGATIVE_INFINITY
  let bestDist = Number.POSITIVE_INFINITY
  let matchedSpecific = false

  for (const r of regions) {
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue
    if (r.minCurrentY !== undefined && currentY < r.minCurrentY) continue
    if (r.maxCurrentY !== undefined && currentY > r.maxCurrentY) continue

    let y = r.yStart
    if (r.yEnd !== undefined && r.axis) {
      const t = r.axis === 'z'
        ? THREE.MathUtils.clamp((z - r.minZ) / Math.max(0.001, r.maxZ - r.minZ), 0, 1)
        : THREE.MathUtils.clamp((x - r.minX) / Math.max(0.001, r.maxX - r.minX), 0, 1)
      y = THREE.MathUtils.lerp(r.yStart, r.yEnd, t)
    }

    // Prefer regions within vertical reach of player's current elevation so stacked levels never snap through roofs.
    const dy = Math.abs(currentY - y)
    if (dy > 2.2) continue

    const prio = r.priority ?? 0
    if (
      !matchedSpecific
      || prio > bestPriority
      || (prio === bestPriority && dy < bestDist)
    ) {
      matchedSpecific = true
      bestPriority = prio
      bestDist = dy
      bestY = y
    }
  }
  return bestY
}

export function makeSlopedRampMesh(
  region: Pick<FloorRegion, 'minX' | 'maxX' | 'minZ' | 'maxZ' | 'yStart' | 'yEnd' | 'axis'>,
  mat: THREE.Material,
  baseY?: number,
): THREE.Mesh {
  const { minX, maxX, minZ, maxZ, yStart } = region
  const yEnd = region.yEnd ?? yStart
  const axis = region.axis ?? 'z'
  const b = baseY ?? Math.min(yStart, yEnd) - 0.14

  const yNW = yStart
  const yNE = axis === 'z' ? yStart : yEnd
  const ySW = axis === 'z' ? yEnd : yStart
  const ySE = yEnd

  const positions: number[] = []
  const uvs: number[] = []
  const uvScale = 0.28

  const pushTri = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number,
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz)
    uvs.push(au, av, bu, bv, cu, cv)
  }

  // Top sloped surface (+Y normal)
  pushTri(
    minX, yNW, minZ, minX * uvScale, minZ * uvScale,
    minX, ySW, maxZ, minX * uvScale, maxZ * uvScale,
    maxX, ySE, maxZ, maxX * uvScale, maxZ * uvScale,
  )
  pushTri(
    minX, yNW, minZ, minX * uvScale, minZ * uvScale,
    maxX, ySE, maxZ, maxX * uvScale, maxZ * uvScale,
    maxX, yNE, minZ, maxX * uvScale, minZ * uvScale,
  )
  // Bottom (-Y)
  pushTri(
    minX, b, minZ, minX * uvScale, minZ * uvScale,
    maxX, b, minZ, maxX * uvScale, minZ * uvScale,
    maxX, b, maxZ, maxX * uvScale, maxZ * uvScale,
  )
  pushTri(
    minX, b, minZ, minX * uvScale, minZ * uvScale,
    maxX, b, maxZ, maxX * uvScale, maxZ * uvScale,
    minX, b, maxZ, minX * uvScale, maxZ * uvScale,
  )
  // West cheek (-X)
  pushTri(
    minX, b, minZ, minZ * uvScale, b * uvScale,
    minX, b, maxZ, maxZ * uvScale, b * uvScale,
    minX, ySW, maxZ, maxZ * uvScale, ySW * uvScale,
  )
  pushTri(
    minX, b, minZ, minZ * uvScale, b * uvScale,
    minX, ySW, maxZ, maxZ * uvScale, ySW * uvScale,
    minX, yNW, minZ, minZ * uvScale, yNW * uvScale,
  )
  // East cheek (+X)
  pushTri(
    maxX, b, maxZ, maxZ * uvScale, b * uvScale,
    maxX, b, minZ, minZ * uvScale, b * uvScale,
    maxX, yNE, minZ, minZ * uvScale, yNE * uvScale,
  )
  pushTri(
    maxX, b, maxZ, maxZ * uvScale, b * uvScale,
    maxX, yNE, minZ, minZ * uvScale, yNE * uvScale,
    maxX, ySE, maxZ, maxZ * uvScale, ySE * uvScale,
  )
  // North face (-Z)
  pushTri(
    maxX, b, minZ, maxX * uvScale, b * uvScale,
    minX, b, minZ, minX * uvScale, b * uvScale,
    minX, yNW, minZ, minX * uvScale, yNW * uvScale,
  )
  pushTri(
    maxX, b, minZ, maxX * uvScale, b * uvScale,
    minX, yNW, minZ, minX * uvScale, yNW * uvScale,
    maxX, yNE, minZ, maxX * uvScale, yNE * uvScale,
  )
  // South face (+Z)
  pushTri(
    minX, b, maxZ, minX * uvScale, b * uvScale,
    maxX, b, maxZ, maxX * uvScale, b * uvScale,
    maxX, ySE, maxZ, maxX * uvScale, ySE * uvScale,
  )
  pushTri(
    minX, b, maxZ, minX * uvScale, b * uvScale,
    maxX, ySE, maxZ, maxX * uvScale, ySE * uvScale,
    minX, ySW, maxZ, minX * uvScale, ySW * uvScale,
  )

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.computeVertexNormals()
  return new THREE.Mesh(geo, mat)
}
