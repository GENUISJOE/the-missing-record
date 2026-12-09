import * as THREE from 'three'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'
import type { CameraMode } from './archive'

type LessonStop = { id: string; title: string; location: string; body: string }

const LESSON_STOPS: LessonStop[] = [
  { id: 'pharaoh', title: 'الملك وأسرته', location: 'القصر الملكي', body: 'كان الملك في قمة المجتمع، وتعيش أسرته في القصر. القصر جزء من المستوطنة وليس المدينة كلها. تظهر هنا قاعة الاستقبال وحديقة صغيرة ومخزن للكتّاب. هذا التصوير التفاعلي مبسّط، وليس إعادة بناء أثرية لموقع محدد.' },
  { id: 'vizier', title: 'الوزير والولاة والكهنة', location: 'حي الإدارة والمعبد', body: 'ضم المستوى الثاني الوزير والولاة والكهنة. ارتبط عملهم بإدارة شؤون البلاد والأقاليم والطقوس الدينية. اختلاف مساحة الدار وقربها من مباني الإدارة يوضح تفاوت المكانة، من دون الادعاء بأن كل أسرة عاشت بالطريقة نفسها.' },
  { id: 'scribe', title: 'الكتّاب والفنانون والحرفيون', location: 'ورشة الكاتب', body: 'عمل الموظفون والفنانون والحرفيون في أعمال متنوعة. جرّب تسجيل حبوب المخزن على لوح تدريبي: اقترب من مكتب الكاتب واضغط E. كانت الكتابة مهارة مهنية مهمة، وكان الفن والحرف جزءاً من الحياة والعمل.' },
  { id: 'workers', title: 'العمال والرعاة والخدم', location: 'حيّ البيوت وورش العمل', body: 'شمل المستوى الرابع العمال الزراعيين والصناعيين والرعاة والحطابين والخدم. البيوت المتقاربة والأثاث البسيط يختلفان عن القصر. جرّب طحن الحبوب أو نسج الكتان في مواضع النشاط.' },
  { id: 'family', title: 'الأسرة والمرأة والأطفال', location: 'بيت الأسرة', body: 'تتناول الدرس الحياة الأسرية وأدوار المرأة وتربية الأطفال. كان المنزل فضاءً للحياة اليومية والعمل، وتختلف مسؤوليات الأفراد باختلاف الأسرة والمكانة. هذه الشخصيات حوارية ثابتة وليست محاكاة اجتماعية شاملة.' },
  { id: 'clothes', title: 'الملابس والحلي والترفيه', location: 'ساحة السوق', body: 'تعرض الساحة نماذج للكتان والحلي والآلات الموسيقية واللهو. اختلفت الخامات والزينة بحسب المكانة والموارد. استخدم نقاط التفاعل للتعرّف على الأشياء ومشاهدة نشاط قصير.' },
  { id: 'home', title: 'بيت من الطوب اللبن', location: 'دار الأسرة', body: 'ادخل البيت المفتوح إلى الساحة: مقاعد منخفضة، أوانٍ، وحصير للتخزين والجلوس. مواد البناء والأثاث اليومي هنا متواضعان مقارنة بفضاءات القصر.' },
  { id: 'granary', title: 'تسجيل المحصول', location: 'مكتب الكاتب', body: 'نشاط: سجّل ثلاث وحدات حبوب في اللوح. هذا تمرين تعليمي مبسط يربط عمل الكاتب بإدارة المخازن، وليس نظاماً تاريخياً حرفياً.' },
  { id: 'grind', title: 'طحن الحبوب', location: 'فناء العمل', body: 'نشاط: أدر حجر الطحن بمحاكاة قصيرة. إعداد الطعام من أعمال الحياة اليومية التي تكررت في المنازل.' },
  { id: 'weave', title: 'نسج الكتان', location: 'ورشة النسيج', body: 'نشاط: مرّر خيوط الكتان بين السداة واللحمة. يعرض المكان صناعةً منزلية/حرفية ودور العاملات والحرفيين، مع التنبيه إلى أن توزيع العمل لم يكن واحداً في كل البيوت.' },
  { id: 'music', title: 'وقت للترفيه', location: 'الساحة العامة', body: 'استمع إلى عازف الساحة وشاهد حلقة رقص صغيرة. الموسيقى والاحتفال من موضوعات الدرس عن الترفيه.' },
  { id: 'return', title: 'العودة إلى قاعة الأرشيف', location: 'بوابة الأرشيف', body: 'اضغط E للعودة. سيبقى ما جمعته من أدلة الأرشيف كما هو.' },
]

const SOCIAL_ZONES = [
  { name: 'القصر الملكي · الملك وأسرته', x: 0, z: -24, color: '#c9a46d' },
  { name: 'حي الإدارة والمعبد · الوزير والولاة والكهنة', x: -17, z: -8, color: '#b38959' },
  { name: 'حي الكتّاب والفنانين والحرفيين', x: 17, z: -7, color: '#a9784b' },
  { name: 'بيوت العمال والرعاة والورش', x: 0, z: 17, color: '#8d6241' },
]

export class KingdomScene {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.1, 180)
  private readonly player = new THREE.Group()
  private readonly avatar = new THREE.Group()
  private readonly colliders: THREE.Box3[] = []
  private readonly stops: Array<LessonStop & { x: number; z: number; mesh: THREE.Group }> = []
  private readonly forward = new THREE.Vector3()
  private readonly right = new THREE.Vector3()
  private readonly desired = new THREE.Vector3()
  private elapsed = 0
  private yaw = Math.PI
  private pitch = -0.08
  private cameraMode: CameraMode = 'third'
  private locked = false
  private interactCooldown = 0

  constructor(private readonly renderer: Renderer, private readonly input: Input) {
    this.scene.background = new THREE.Color('#d9ad70')
    this.scene.fog = new THREE.Fog('#d9ad70', 58, 145)
    this.scene.add(new THREE.HemisphereLight('#fff0ce', '#705038', 1.65))
    const sun = new THREE.DirectionalLight('#ffe1ac', 3.2)
    sun.position.set(-32, 48, 24)
    sun.castShadow = true
    sun.shadow.mapSize.set(renderer.shadowMapSize, renderer.shadowMapSize)
    sun.shadow.camera.left = -52; sun.shadow.camera.right = 52
    sun.shadow.camera.top = 48; sun.shadow.camera.bottom = -48
    sun.shadow.camera.far = 150
    this.scene.add(sun, sun.target)
    this.makeMaterialsAndGround()
    this.buildSettlement()
    this.buildAvatar()
    this.player.position.set(0, 0, 37)
    this.scene.add(this.player)
    this.updateCamera(1)
  }

  setInputLocked(value: boolean): void { this.locked = value }
  setCameraMode(mode: CameraMode): void { this.cameraMode = mode }
  toggleCameraMode(): CameraMode { this.cameraMode = this.cameraMode === 'first' ? 'third' : 'first'; return this.cameraMode }
  get cameraModeLabel(): string { return this.cameraMode === 'first' ? 'منظور الشخص الأول' : 'منظور الشخص الثالث' }
  get progressCount(): number { return 3 }
  get collectedIds(): never[] { return [] }
  getObjective(): string { return 'استكشف المستوطنة: لاحظ اختلاف البيوت والأعمال بين طبقات المجتمع.' }
  getZoneLabel(): string {
    const nearest = SOCIAL_ZONES.reduce((a, b) => Math.hypot(this.player.position.x-a.x,this.player.position.z-a.z) < Math.hypot(this.player.position.x-b.x,this.player.position.z-b.z) ? a : b)
    return nearest.name
  }
  getNearbyAction(): { label: string; id: string } | undefined {
    const nearest = this.closestStop()
    return nearest ? { label: nearest.title, id: nearest.id } : undefined
  }
  consumeInteraction(): string | undefined {
    if (!this.input.consume('interact') && !this.input.consume('dash')) return undefined
    return this.closestStop()?.id
  }
  getLesson(id: string): LessonStop | undefined { return LESSON_STOPS.find(s => s.id === id) }
  step(dt: number): void {
    this.elapsed += dt
    this.interactCooldown = Math.max(0, this.interactCooldown - dt)
    const look = this.input.takeLook()
    if (!this.locked) {
      this.yaw -= look.x
      this.pitch = THREE.MathUtils.clamp(this.pitch - look.y, -0.78, 0.62)
      const moving = Math.hypot(this.input.move.x, this.input.move.y) > 0.02
      const speed = this.input.held('sprint') ? 7 : 4.1
      this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw))
      this.right.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw))
      this.desired.set(0,0,0).addScaledVector(this.forward,this.input.move.y*speed*dt).addScaledVector(this.right,this.input.move.x*speed*dt)
      this.player.position.x = THREE.MathUtils.clamp(this.player.position.x + this.desired.x, -42, 42)
      this.player.position.z = THREE.MathUtils.clamp(this.player.position.z + this.desired.z, -39, 41)
      this.resolveCollisions()
      if (moving) this.avatar.rotation.y = Math.atan2(this.desired.x, this.desired.z) - Math.PI
      this.avatar.position.y = moving ? Math.abs(Math.sin(this.elapsed * 9)) * 0.045 : 0
    }
    this.updateCamera(dt)
    for (const stop of this.stops) stop.mesh.rotation.y = Math.sin(this.elapsed * 1.2 + stop.x) * 0.035
  }
  render(): void { this.renderer.render(this.scene, this.camera) }

  private makeMaterialsAndGround(): void {
    const sand = new THREE.MeshStandardMaterial({ color: '#d2aa72', roughness: 0.97 })
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 105), sand)
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.055, 0); ground.receiveShadow = true
    this.scene.add(ground)
    const road = new THREE.MeshStandardMaterial({ color: '#b68b58', roughness: 1 })
    for (const [x,z,w,d] of [[0,0,9,88],[0,-8,82,7],[0,15,70,6]] as number[][]) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w,d),road); mesh.rotation.x=-Math.PI/2; mesh.position.set(x,0,z); this.scene.add(mesh)
    }
    for (let i=0;i<80;i++) {
      const x=((i*37)%97)-48, z=((i*53)%89)-44
      if (Math.abs(x)<6 || Math.abs(z+8)<4) continue
      const pebble=new THREE.Mesh(new THREE.DodecahedronGeometry(.12+(i%4)*.05,0),new THREE.MeshStandardMaterial({color:i%2?'#92704b':'#e4c18a',roughness:1}))
      pebble.position.set(x,.04,z); pebble.scale.y=.3; this.scene.add(pebble)
    }
  }

  private buildSettlement(): void {
    for (const zone of SOCIAL_ZONES) this.makePlaque(zone.x, zone.z, zone.name)
    // Palace and attached reception courtyard: intentionally one quarter of a wider town.
    this.buildHouse(0,-24,18,12,'#ddbf87','palace')
    this.buildColonnade(-8,-14,8)
    // Administrator/priest courtyard; small annexes and a simple shrine.
    this.buildHouse(-18,-8,11,9,'#c7a276','admin')
    this.buildHouse(-28,-5,7,7,'#bd9767','admin')
    this.buildShrine(-18,-17)
    // Scribe and craft quarter with accessible open-front workshops.
    this.buildHouse(18,-7,11,8,'#c39a65','scribe')
    this.buildHouse(29,-5,8,7,'#b78a59','workshop')
    this.makeAwning(14,2,'#a45237'); this.makeAwning(26,4,'#3d6864')
    // Worker and family courtyard. Open-front rooms expose interiors for walk-in inspection.
    this.buildHouse(-9,17,10,8,'#b58b5c','home')
    this.buildHouse(8,18,9,7,'#a97e52','home')
    this.buildHouse(22,17,10,8,'#a87b4d','home')
    this.buildOven(-20,22); this.buildMill(-15,13); this.buildLoom(14,15)
    this.buildWaterShaduf(-29,19)
    this.buildPalaceGarden(0,-35)
    this.addStop('pharaoh',0,-22,1.8,'#caa95e')
    this.addStop('vizier',-18,-7,1.65,'#607e78')
    this.addStop('scribe',17,-6,1.7,'#8d5140')
    this.addStop('family',8,18,1.6,'#765b84')
    this.addStop('workers',-23,17,1.7,'#65563c')
    this.addStop('home',-9,16,1.25,'#507e75')
    this.addStop('granary',18,-1,1.25,'#687644')
    this.addStop('grind',-15,13,1.3,'#8b613a')
    this.addStop('weave',14,14,1.3,'#596f80')
    this.addStop('music',0,7,1.8,'#92713e')
    this.addStop('clothes',25,4,1.8,'#9c5e50')
    this.addStop('return',0,37,2.3,'#39766c')
    this.addNPC(-18,-6,'كاتب الإدارة','#d5b37e'); this.addNPC(17,-5,'حرفيّة النسيج','#a95744')
    this.addNPC(8,19,'أمّ مع طفلها','#735b8a'); this.addNPC(-23,18,'عامل في الحقل','#584d37')
    this.addNPC(0,-22,'حارس القصر','#84683f'); this.addNPC(0,8,'عازف الناي','#8a7045')
    this.addWall(0,-43,90,.8); this.addWall(-46,0,.8,88); this.addWall(46,0,.8,88)
    // Accessible path to the Archive gateway at the southern edge.
    this.makeGate(0,39)
  }

  private buildHouse(x:number,z:number,w:number,d:number,color:string,kind:string):void {
    const wall=new THREE.MeshStandardMaterial({color,roughness:.94})
    const trim=new THREE.MeshStandardMaterial({color:'#7d5b3a',roughness:.9})
    const house=new THREE.Group(); house.position.set(x,0,z)
    const h=kind==='palace'?5.5:3.1
    const add=(ww:number,hh:number,dd:number,px:number,py:number,pz:number,mat:THREE.Material)=>{
      const m=new THREE.Mesh(new THREE.BoxGeometry(ww,hh,dd),mat);m.position.set(px,py,pz);m.castShadow=true;m.receiveShadow=true;house.add(m)
    }
    // Three walls leave a walk-in opening facing the central avenue.
    add(w,h,.42,0,h/2,-d/2,wall); add(.42,h,d,-w/2,h/2,0,wall); add(.42,h,d,w/2,h/2,0,wall)
    const frontSide=(w-2.4)/2; add(frontSide,h,.42,-(w+2.4)/4,h/2,d/2,wall);add(frontSide,h,.42,(w+2.4)/4,h/2,d/2,wall)
    add(w+.7,.55,d+.7,0,h+.08,0,trim)
    add(w,.22,d,0,.14,0,new THREE.MeshStandardMaterial({color:'#a27b50',roughness:1}))
    // reed mat/bench, jars, low storage chests visible inside
    add(Math.min(2.5,w*.3),.28,.78,-w*.22,.42,-d*.12,trim)
    for(let i=0;i<3;i++){
      const jar=new THREE.Mesh(new THREE.CylinderGeometry(.24,.32,.68,12),new THREE.MeshStandardMaterial({color:['#a45e3e','#bd9b65','#74654b'][i],roughness:.8}))
      jar.position.set(-w*.25+i*.7,.45,-d*.31);jar.castShadow=true;house.add(jar)
    }
    this.scene.add(house)
    this.addBoxCollider(x-w/2,z,.22,d/2);this.addBoxCollider(x+w/2,z,.22,d/2)
    this.addBoxCollider(x,z-d/2,w/2,.22);this.addBoxCollider(x-(w+2.4)/4,z+d/2,frontSide/2,.22);this.addBoxCollider(x+(w+2.4)/4,z+d/2,frontSide/2,.22)
  }
  private buildColonnade(x:number,z:number,count:number):void{
    for(let i=0;i<count;i++){
      const p=new THREE.Mesh(new THREE.CylinderGeometry(.36,.48,4.5,12),new THREE.MeshStandardMaterial({color:'#d8bd8b',roughness:.82}));p.position.set(x+i*2.3,2.25,z);p.castShadow=true;this.scene.add(p)
      const cap=new THREE.Mesh(new THREE.CylinderGeometry(.72,.48,.45,12),new THREE.MeshStandardMaterial({color:'#70826b',roughness:.75}));cap.position.set(x+i*2.3,4.65,z);this.scene.add(cap)
      this.addBoxCollider(x+i*2.3,z,.5,.5)
    }
    const beam=new THREE.Mesh(new THREE.BoxGeometry(count*2.3+1,.45,.8),new THREE.MeshStandardMaterial({color:'#c8a775'}));beam.position.set(x+(count-1)*1.15,4.9,z);beam.castShadow=true;this.scene.add(beam)
  }
  private buildShrine(x:number,z:number):void{
    const base=new THREE.Mesh(new THREE.BoxGeometry(7,.45,6),new THREE.MeshStandardMaterial({color:'#92744e'}));base.position.set(x,.22,z);this.scene.add(base)
    this.buildColonnade(x-2.5,z-1,3)
    const altar=new THREE.Mesh(new THREE.BoxGeometry(2,.8,1),new THREE.MeshStandardMaterial({color:'#b99861'}));altar.position.set(x, .75,z+1.7);this.scene.add(altar)
  }
  private makeAwning(x:number,z:number,color:string):void{
    const c=new THREE.MeshStandardMaterial({color,roughness:.9})
    for(const dx of [-2.3,2.3]){const pole=new THREE.Mesh(new THREE.CylinderGeometry(.09,.12,3,8),new THREE.MeshStandardMaterial({color:'#755436'}));pole.position.set(x+dx,1.5,z);this.scene.add(pole)}
    const top=new THREE.Mesh(new THREE.BoxGeometry(5.4,.16,3.2),c);top.position.set(x,3,z);top.rotation.z=-.05;this.scene.add(top)
    const counter=new THREE.Mesh(new THREE.BoxGeometry(4.2,.9,.8),new THREE.MeshStandardMaterial({color:'#84613e'}));counter.position.set(x,.48,z+1.4);this.scene.add(counter)
  }
  private buildOven(x:number,z:number):void{
    const clay=new THREE.MeshStandardMaterial({color:'#984f35',roughness:.95})
    const oven=new THREE.Mesh(new THREE.CylinderGeometry(.85,.95,1.6,16),clay);oven.position.set(x,.8,z);oven.castShadow=true;this.scene.add(oven);this.addBoxCollider(x,z,.9,.9)
    const mouth=new THREE.Mesh(new THREE.CircleGeometry(.32,16),new THREE.MeshBasicMaterial({color:'#f39a46'}));mouth.position.set(x,.58,z+.91);this.scene.add(mouth)
  }
  private buildMill(x:number,z:number):void{
    const stone=new THREE.MeshStandardMaterial({color:'#8e7a60',roughness:1})
    const base=new THREE.Mesh(new THREE.CylinderGeometry(.62,.72,.28,20),stone);base.position.set(x,.16,z);this.scene.add(base)
    const top=new THREE.Mesh(new THREE.CylinderGeometry(.48,.48,.24,20),new THREE.MeshStandardMaterial({color:'#a38a66'}));top.position.set(x,.42,z);this.scene.add(top)
    const bar=new THREE.Mesh(new THREE.BoxGeometry(1.1,.08,.12),new THREE.MeshStandardMaterial({color:'#5f422d'}));bar.position.set(x,.57,z);this.scene.add(bar)
  }
  private buildLoom(x:number,z:number):void{
    const wood=new THREE.MeshStandardMaterial({color:'#694a31',roughness:.9})
    for(const dx of [-.9,.9]){const p=new THREE.Mesh(new THREE.CylinderGeometry(.07,.08,2.1,8),wood);p.position.set(x+dx,1.05,z);this.scene.add(p)}
    for(const y of [.25,1.95]){const b=new THREE.Mesh(new THREE.CylinderGeometry(.08,.08,2,8),wood);b.rotation.z=Math.PI/2;b.position.set(x,y,z);this.scene.add(b)}
    const threads=new THREE.Mesh(new THREE.PlaneGeometry(1.5,1.4),new THREE.MeshStandardMaterial({color:'#e5cf9f',side:THREE.DoubleSide,roughness:.8}));threads.position.set(x,1.1,z+.03);this.scene.add(threads)
  }
  private buildWaterShaduf(x:number,z:number):void{
    const wood=new THREE.MeshStandardMaterial({color:'#694a31'})
    for(const dx of [-.4,.4]){const p=new THREE.Mesh(new THREE.CylinderGeometry(.08,.12,3,8),wood);p.position.set(x+dx,1.5,z);this.scene.add(p)}
    const beam=new THREE.Mesh(new THREE.CylinderGeometry(.08,.08,3,8),wood);beam.rotation.z=Math.PI/2;beam.position.set(x,3,z);this.scene.add(beam)
    const water=new THREE.Mesh(new THREE.CylinderGeometry(.8,.8,.08,24),new THREE.MeshStandardMaterial({color:'#497d83',roughness:.3,metalness:.1}));water.position.set(x,0,z+1.6);this.scene.add(water)
  }
  private buildPalaceGarden(x:number,z:number):void{
    for(let i=0;i<8;i++){const t=new THREE.Group();const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.16,.23,3,8),new THREE.MeshStandardMaterial({color:'#775336'}));trunk.position.y=1.5;t.add(trunk)
      for(let j=0;j<7;j++){const leaf=new THREE.Mesh(new THREE.ConeGeometry(.24,3,6),new THREE.MeshStandardMaterial({color:'#52704c'}));leaf.position.y=3.5;leaf.rotation.z=(j/7)*Math.PI*2;leaf.rotation.x=.45;t.add(leaf)}
      t.position.set(x-9+(i%4)*6,0,z+Math.floor(i/4)*5);this.scene.add(t)}
    const pool=new THREE.Mesh(new THREE.BoxGeometry(8,.12,3),new THREE.MeshStandardMaterial({color:'#527e82',roughness:.25}));pool.position.set(x, .02,z);this.scene.add(pool)
  }
  private buildAvatar():void{
    const linen=new THREE.MeshStandardMaterial({color:'#e6d7b4',roughness:.9});const skin=new THREE.MeshStandardMaterial({color:'#9f6848',roughness:.82});const dark=new THREE.MeshStandardMaterial({color:'#493729'})
    const body=new THREE.Mesh(new THREE.CylinderGeometry(.27,.38,1.15,12),linen);body.position.y=1.05;body.castShadow=true;this.avatar.add(body)
    const head=new THREE.Mesh(new THREE.SphereGeometry(.25,16,12),skin);head.position.y=1.83;head.castShadow=true;this.avatar.add(head)
    const hair=new THREE.Mesh(new THREE.SphereGeometry(.255,16,10,0,Math.PI*2,0,Math.PI*.58),dark);hair.position.set(0,1.9,0);this.avatar.add(hair)
    for(const x of [-.13,.13]){const leg=new THREE.Mesh(new THREE.CylinderGeometry(.09,.1,.65,8),skin);leg.position.set(x,.32,0);this.avatar.add(leg)}
    this.player.add(this.avatar)
  }
  private addNPC(x:number,z:number,name:string,color:string):void{
    const root=new THREE.Group();root.position.set(x,0,z)
    const robe=new THREE.Mesh(new THREE.CylinderGeometry(.25,.35,1.2,10),new THREE.MeshStandardMaterial({color,roughness:.85}));robe.position.y=.9;robe.castShadow=true;root.add(robe)
    const head=new THREE.Mesh(new THREE.SphereGeometry(.2,12,10),new THREE.MeshStandardMaterial({color:'#a36d4d'}));head.position.y=1.65;root.add(head)
    const tag=new THREE.Group();tag.position.set(0,2.25,0);const disk=new THREE.Mesh(new THREE.CircleGeometry(.14,12),new THREE.MeshBasicMaterial({color:'#f2d89c'}));tag.add(disk);root.add(tag);root.userData.name=name;this.scene.add(root)
  }
  private addStop(id:string,x:number,z:number,r:number,color:string):void{
    const data=LESSON_STOPS.find(s=>s.id===id)!;const mesh=new THREE.Group();mesh.position.set(x,.15,z)
    const ring=new THREE.Mesh(new THREE.TorusGeometry(r,.035,7,24),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.18,roughness:.4}));ring.rotation.x=-Math.PI/2;mesh.add(ring)
    const orb=new THREE.Mesh(new THREE.SphereGeometry(.13,12,8),new THREE.MeshBasicMaterial({color}));orb.position.y=.36;mesh.add(orb)
    this.scene.add(mesh);this.stops.push({...data,x,z,mesh})
  }
  private makePlaque(x:number,z:number,text:string):void{
    const m=new THREE.Group();m.position.set(x,0,z)
    const post=new THREE.Mesh(new THREE.CylinderGeometry(.1,.14,2.3,8),new THREE.MeshStandardMaterial({color:'#765637'}));post.position.y=1.15;m.add(post)
    const board=new THREE.Mesh(new THREE.BoxGeometry(5,.75,.15),new THREE.MeshStandardMaterial({color:'#665039'}));board.position.y=2.1;m.add(board)
    const label=LESSON_STOPS.find(s=>text.includes(s.title))?.title
    // Arabic lettering is supplied by the HUD; plaques remain identifiable through spatial grouping.
    if(label) board.userData.label=label
    this.scene.add(m)
  }
  private makeGate(x:number,z:number):void{
    const stone=new THREE.MeshStandardMaterial({color:'#8a6948',roughness:.85});const gold=new THREE.MeshStandardMaterial({color:'#c69a51',metalness:.45,roughness:.5})
    for(const dx of [-2.4,2.4]){const p=new THREE.Mesh(new THREE.BoxGeometry(.45,5,.5),stone);p.position.set(x+dx,2.5,z);p.castShadow=true;this.scene.add(p)}
    const beam=new THREE.Mesh(new THREE.BoxGeometry(5.3,.5,.6),gold);beam.position.set(x,5,z);this.scene.add(beam)
    const panel=new THREE.Mesh(new THREE.BoxGeometry(4,3.8,.22),new THREE.MeshStandardMaterial({color:'#315952',emissive:'#17392f',emissiveIntensity:.4}));panel.position.set(x,2,z-.05);this.scene.add(panel)
  }
  private buildWall(x:number,z:number,w:number,d:number):void{const m=new THREE.Mesh(new THREE.BoxGeometry(w,2.3,d),new THREE.MeshStandardMaterial({color:'#a17d51'}));m.position.set(x,1.15,z);this.scene.add(m);this.addBoxCollider(x,z,w/2,d/2)}
  private addWall(x:number,z:number,w:number,d:number):void{this.buildWall(x,z,w,d)}
  private addBoxCollider(x:number,z:number,hx:number,hz:number):void{this.colliders.push(new THREE.Box3(new THREE.Vector3(x-hx,0,z-hz),new THREE.Vector3(x+hx,3,z+hz)))}
  private resolveCollisions():void{
    const p=this.player.position
    for(const b of this.colliders){const cx=THREE.MathUtils.clamp(p.x,b.min.x,b.max.x),cz=THREE.MathUtils.clamp(p.z,b.min.z,b.max.z);let dx=p.x-cx,dz=p.z-cz;const d=Math.hypot(dx,dz);if(d<.42){if(d<1e-5){dx=p.x-(b.min.x+b.max.x)/2;dz=p.z-(b.min.z+b.max.z)/2}const l=Math.hypot(dx,dz)||1;p.x+=dx/l*(.42-d);p.z+=dz/l*(.42-d)}}
  }
  private closestStop(): (LessonStop & {x:number;z:number;mesh:THREE.Group})|undefined{
    let best=2.4;let found:typeof this.stops[number]|undefined
    for(const s of this.stops){const d=Math.hypot(this.player.position.x-s.x,this.player.position.z-s.z);if(d<best){best=d;found=s}}
    return found
  }
  private updateCamera(dt:number):void{
    const forward=this.forward.set(Math.sin(this.yaw)*Math.cos(this.pitch),Math.sin(this.pitch),Math.cos(this.yaw)*Math.cos(this.pitch))
    if(this.cameraMode==='first') this.camera.position.lerp(new THREE.Vector3(this.player.position.x,this.player.position.y+1.65,this.player.position.z),1-Math.pow(.0001,dt))
    else this.camera.position.lerp(new THREE.Vector3(this.player.position.x-Math.sin(this.yaw)*5.7,this.player.position.y+2.5,this.player.position.z-Math.cos(this.yaw)*5.7),1-Math.pow(.001,dt))
    this.avatar.visible=this.cameraMode==='third'
    const target=new THREE.Vector3(this.player.position.x,this.player.position.y+1.3,this.player.position.z).addScaledVector(forward,5)
    this.camera.lookAt(target)
  }
}
