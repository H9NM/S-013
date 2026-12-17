import * as THREE from 'three';

const COLORS = [0x2d4a6b, 0x6b2d2d, 0x2d6b45, 0x6b5a2d, 0x4f2d6b, 0x2d666b];

/** Another night-shift worker: a plain figure in a coloured work jacket, with a flashlight and a name. */
export class Avatar {
  root = new THREE.Group();
  body = new THREE.Group();
  head: THREE.Mesh;
  legs: THREE.Object3D[] = [];
  arm: THREE.Object3D;
  light: THREE.SpotLight;
  private lens: THREE.Mesh;
  private phase = 0;
  pos = new THREE.Vector3(); yaw = 0; pitch = 0;
  private tpos = new THREE.Vector3(); private tyaw = 0;
  crouch = false; prone = false; fl = false; hidden = false; alive = true;
  private first = true;

  constructor(public name: string, idx: number) {
    const jacket = new THREE.MeshStandardMaterial({ color: COLORS[idx % COLORS.length], roughness: 0.8 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xc29a7c, roughness: 0.7 });
    this.root.add(this.body);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.45, 4, 10), jacket); torso.position.y = 1.2; torso.scale.z = 0.7; this.body.add(torso);
    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), skin); this.head.position.y = 1.64; this.body.add(this.head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1b140f })); hair.position.y = 0.01; this.head.add(hair);
    for (const s of [-1, 1]) {
      const leg = new THREE.Object3D(); leg.position.set(s * 0.1, 0.88, 0); this.body.add(leg);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.7, 4, 8), pants); m.position.y = -0.44; leg.add(m);
      this.legs.push(leg);
    }
    const armL = new THREE.Object3D(); armL.position.set(-0.27, 1.42, 0); this.body.add(armL);
    const am = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.55, 4, 8), jacket); am.position.y = -0.32; armL.add(am);
    this.arm = new THREE.Object3D(); this.arm.position.set(0.27, 1.42, 0); this.body.add(this.arm);
    const ar = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.55, 4, 8), jacket); ar.position.y = -0.32; this.arm.add(ar);
    const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8), new THREE.MeshStandardMaterial({ color: 0x111111 })); torch.position.set(0, -0.66, 0.06); torch.rotation.x = Math.PI / 2; this.arm.add(torch);
    this.lens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 10), new THREE.MeshBasicMaterial({ color: 0xfff4d8 })); this.lens.position.set(0, -0.66, 0.165); this.arm.add(this.lens);
    this.light = new THREE.SpotLight(0xfff1d6, 26, 22, 0.45, 0.45, 1.6); this.light.position.set(0, -0.66, 0.17); this.arm.add(this.light);
    const tgt = new THREE.Object3D(); tgt.position.set(0, -0.66, 4); this.arm.add(tgt); this.light.target = tgt;
    // name over the head
    const c = document.createElement('canvas'); c.width = 256; c.height = 48; const g = c.getContext('2d')!;
    g.font = '600 26px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(0,0,0,0.55)'; const w = g.measureText(name).width + 24; g.fillRect(128 - w / 2, 4, w, 38);
    g.fillStyle = '#f4efe6'; g.fillText(name, 128, 32);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true, fog: false }));
    tag.scale.set(0.9, 0.17, 1); tag.position.y = 2.0; tag.renderOrder = 10; this.root.add(tag);
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  }

  set(x: number, y: number, z: number, yaw: number, pitch: number) {
    this.tpos.set(x, y, z); this.tyaw = yaw; this.pitch = pitch;
    if (this.first) { this.first = false; this.pos.copy(this.tpos); this.yaw = yaw; }
  }

  update(dt: number) {
    const before = this.pos.clone();
    this.pos.lerp(this.tpos, Math.min(1, dt * 12));
    let dy = this.tyaw - this.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += dy * Math.min(1, dt * 12);
    const speed = before.distanceTo(this.pos) / Math.max(dt, 1e-3);
    this.phase += speed * dt * 4;
    const sw = Math.min(1, speed / 2) * 0.6;
    this.legs[0].rotation.x = Math.sin(this.phase) * sw; this.legs[1].rotation.x = -Math.sin(this.phase) * sw;
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw + Math.PI; // the player's yaw faces -z
    const low = this.prone ? 0.25 : this.crouch ? 0.62 : 1;
    this.body.scale.y = low; this.body.position.y = 0;
    this.arm.rotation.x = -1.35 - this.pitch * 0.9;
    this.head.rotation.x = -this.pitch * 0.6;
    this.root.visible = !this.hidden && this.alive;
    this.light.visible = this.fl && this.root.visible;
    (this.lens.material as THREE.MeshBasicMaterial).color.setHex(this.fl ? 0xfff4d8 : 0x222222);
  }
}
