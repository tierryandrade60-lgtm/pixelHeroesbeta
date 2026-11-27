import * as THREE from 'three';

const CABLE_GEO = new THREE.CylinderGeometry(0.016, 0.016, 1.0, 6);
CABLE_GEO.rotateX(Math.PI * 0.5);

const HOOK_BODY_GEO = new THREE.ConeGeometry(0.072, 0.22, 4);
HOOK_BODY_GEO.rotateX(Math.PI * 0.5);

const BULLET_BOLT_GEO = new THREE.CylinderGeometry(0.032, 0.018, 1.0, 6);
BULLET_BOLT_GEO.rotateX(Math.PI * 0.5);

const TASER_ORB_GEO = new THREE.OctahedronGeometry(0.095, 0);
const TASER_ARC_GEO = new THREE.CylinderGeometry(0.014, 0.014, 1.0, 4);
const IMPACT_RING_GEO = new THREE.RingGeometry(0.24, 0.56, 24);
IMPACT_RING_GEO.rotateX(-Math.PI * 0.5);

const SPARK_GEO = new THREE.OctahedronGeometry(0.072, 0);
const GAS_PUFF_GEO = new THREE.IcosahedronGeometry(0.55, 1);
const GAS_RING_GEO = new THREE.RingGeometry(0.82, 1.0, 28);
GAS_RING_GEO.rotateX(-Math.PI * 0.5);

interface TransientTracer {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
}

interface MovingProjectileFx {
  group: THREE.Group;
  mats: THREE.Material[];
  start: THREE.Vector3;
  end: THREE.Vector3;
  age: number;
  duration: number;
  spinSpeed: number;
}

interface RingBurstFx {
  group: THREE.Group;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  sparks: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3 }>;
  sparkMat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  maxRadius: number;
}

interface BodyLightningArc {
  group: THREE.Group;
  bolts: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }>;
  age: number;
  duration: number;
}

interface ToxicGasPuff {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  angle: number;
  radialDist: number;
  baseY: number;
  orbitSpeed: number;
  bobPhase: number;
  baseScale: number;
}

interface ToxicGasCloudFx {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  puffs: ToxicGasPuff[];
  age: number;
  duration: number;
  radius: number;
}

const _delta = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();

export class BlackWidowVfxSystem {
  private readonly parent: THREE.Object3D;
  private readonly tracers: TransientTracer[] = [];
  private readonly projectiles: MovingProjectileFx[] = [];
  private readonly bursts: RingBurstFx[] = [];
  private readonly bodyArcs: BodyLightningArc[] = [];
  private readonly gasClouds: ToxicGasCloudFx[] = [];

  // Active single grapple cable + hook claw visual for this rig/owner
  private grappleGroup: THREE.Group | null = null;
  private grappleCable: THREE.Mesh | null = null;
  private grappleHook: THREE.Mesh | null = null;
  private grappleCableMat: THREE.MeshBasicMaterial | null = null;
  private grappleHookMat: THREE.MeshBasicMaterial | null = null;

  constructor(parent: THREE.Object3D) {
    this.parent = parent;
  }

  public setGrappleCable(
    active: boolean,
    origin?: THREE.Vector3,
    anchor?: THREE.Vector3,
  ): void {
    if (!active || !origin || !anchor) {
      if (this.grappleGroup) {
        this.grappleGroup.visible = false;
      }
      return;
    }

    if (!this.grappleGroup) {
      this.grappleGroup = new THREE.Group();
      this.grappleCableMat = new THREE.MeshBasicMaterial({
        color: 0xdbeafe,
        transparent: true,
        opacity: 0.94,
      });
      this.grappleHookMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.98,
      });
      this.grappleCable = new THREE.Mesh(CABLE_GEO, this.grappleCableMat);
      this.grappleHook = new THREE.Mesh(HOOK_BODY_GEO, this.grappleHookMat);
      this.grappleGroup.add(this.grappleCable, this.grappleHook);
      this.parent.add(this.grappleGroup);
    }

    this.grappleGroup.visible = true;
    _delta.subVectors(anchor, origin);
    const len = Math.max(0.15, _delta.length());
    _mid.addVectors(origin, anchor).multiplyScalar(0.5);

    if (this.grappleCable) {
      this.grappleCable.position.copy(_mid);
      this.grappleCable.lookAt(anchor);
      this.grappleCable.scale.set(1, 1, len);
    }
    if (this.grappleHook) {
      this.grappleHook.position.copy(anchor);
      this.grappleHook.lookAt(anchor.x + _delta.x, anchor.y + _delta.y, anchor.z + _delta.z);
    }
  }

  public spawnGrappleImpact(pos: THREE.Vector3, isTargetHit: boolean): void {
    this.spawnRingBurst(
      pos,
      isTargetHit ? 0x38bdf8 : 0xbae6fd,
      isTargetHit ? 2.4 : 1.35,
      isTargetHit ? 10 : 6,
      0.34,
    );
  }

  public spawnOrangePistolShot(origin: THREE.Vector3, target: THREE.Vector3): void {
    _delta.subVectors(target, origin);
    const dist = Math.max(0.5, _delta.length());
    const travelDur = THREE.MathUtils.clamp(dist / 64, 0.05, 0.22);

    // Subtle instantaneous orange tracer flash
    _mid.addVectors(origin, target).multiplyScalar(0.5);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffb74d,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tracerMesh = new THREE.Mesh(BULLET_BOLT_GEO, tracerMat);
    tracerMesh.position.copy(_mid);
    tracerMesh.lookAt(target);
    tracerMesh.scale.set(0.6, 0.6, dist);
    this.parent.add(tracerMesh);
    this.tracers.push({ mesh: tracerMesh, mat: tracerMat, age: 0, duration: 0.08 });

    // Glowing visible orange gun bolt projectile flying toward target
    const group = new THREE.Group();
    group.position.copy(origin);
    group.lookAt(target);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff6d00,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerBolt = new THREE.Mesh(BULLET_BOLT_GEO, outerMat);
    outerBolt.scale.set(1.6, 1.6, 0.72);
    const innerBolt = new THREE.Mesh(BULLET_BOLT_GEO, coreMat);
    innerBolt.scale.set(0.9, 0.9, 0.56);
    group.add(outerBolt, innerBolt);
    this.parent.add(group);

    this.projectiles.push({
      group,
      mats: [outerMat, coreMat],
      start: origin.clone(),
      end: target.clone(),
      age: 0,
      duration: travelDur,
      spinSpeed: 18,
    });

    this.spawnRingBurst(target, 0xff8c24, 1.05, 5, 0.2);
  }

  public spawnTaserProjectile(origin: THREE.Vector3, target: THREE.Vector3): void {
    _delta.subVectors(target, origin);
    const dist = Math.max(0.5, _delta.length());
    const travelDur = THREE.MathUtils.clamp(dist / 42, 0.06, 0.3);

    // Small glowing blue shock particle + crackling core
    const group = new THREE.Group();
    group.position.copy(origin);
    group.lookAt(target);

    const orbMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const coreOrb = new THREE.Mesh(TASER_ORB_GEO, orbMat);
    coreOrb.scale.setScalar(0.95);
    const haloOrb = new THREE.Mesh(TASER_ORB_GEO, haloMat);
    haloOrb.scale.setScalar(1.65);
    const tail = new THREE.Mesh(BULLET_BOLT_GEO, haloMat);
    tail.position.z = -0.26;
    tail.scale.set(1.1, 1.1, 0.52);

    group.add(coreOrb, haloOrb, tail);
    this.parent.add(group);

    this.projectiles.push({
      group,
      mats: [orbMat, haloMat],
      start: origin.clone(),
      end: target.clone(),
      age: 0,
      duration: travelDur,
      spinSpeed: 26,
    });
  }

  public spawnTaserImpact(pos: THREE.Vector3): void {
    this.spawnRingBurst(pos, 0x38bdf8, 2.2, 12, 0.36);
    this.spawnBodyLightningArcs(pos, 4);
  }

  public spawnBodyLightningArcs(centerPos: THREE.Vector3, boltCount = 3): void {
    const group = new THREE.Group();
    group.position.copy(centerPos);
    this.parent.add(group);

    const bolts: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
    for (let i = 0; i < boltCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x7dd3fc : 0x38bdf8,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(TASER_ARC_GEO, mat);
      const ang = Math.random() * Math.PI * 2;
      const rad = 0.16 + Math.random() * 0.24;
      mesh.position.set(
        Math.cos(ang) * rad,
        (Math.random() - 0.5) * 0.95,
        Math.sin(ang) * rad,
      );
      mesh.rotation.set(
        (Math.random() - 0.5) * 2.4,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 2.4,
      );
      const len = 0.34 + Math.random() * 0.42;
      mesh.scale.set(1, len, 1);
      group.add(mesh);
      bolts.push({ mesh, mat });
    }

    this.bodyArcs.push({
      group,
      bolts,
      age: 0,
      duration: 0.14,
    });
  }

  public spawnToxicCanisterThrow(
    origin: THREE.Vector3,
    landingPos: THREE.Vector3,
    travelSec: number,
  ): void {
    const group = new THREE.Group();
    group.position.copy(origin);

    const bodyMat = new THREE.MeshBasicMaterial({
      color: 0x16a34a,
      transparent: true,
      opacity: 0.96,
    });
    const bandMat = new THREE.MeshBasicMaterial({
      color: 0x86efac,
      transparent: true,
      opacity: 0.98,
    });
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.24, 8),
      bodyMat,
    );
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.092, 0.092, 0.075, 8),
      bandMat,
    );
    group.add(body, band);
    this.parent.add(group);

    this.projectiles.push({
      group,
      mats: [bodyMat, bandMat],
      start: origin.clone(),
      end: landingPos.clone(),
      age: 0,
      duration: Math.max(0.08, travelSec),
      spinSpeed: 20,
    });
  }

  public spawnToxicGasCloud(
    pos: THREE.Vector3,
    durationSec = 3.0,
    radius = 3.4,
  ): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y + 0.05, pos.z);
    this.parent.add(group);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(GAS_RING_GEO, ringMat);
    ringMesh.scale.setScalar(radius);
    group.add(ringMesh);

    const puffs: ToxicGasPuff[] = [];
    const puffColors = [0x22c55e, 0x4ade80, 0x16a34a, 0x84cc16];
    const puffCount = 12;
    for (let i = 0; i < puffCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: puffColors[i % puffColors.length],
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(GAS_PUFF_GEO, mat);
      const angle = (i / puffCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const radialDist = (i === 0 ? 0.15 : 0.3 + Math.random() * 0.58) * radius;
      const baseY = 0.38 + Math.random() * 0.85;
      const baseScale = 0.95 + Math.random() * 0.85;
      mesh.position.set(
        Math.cos(angle) * radialDist,
        baseY,
        Math.sin(angle) * radialDist,
      );
      mesh.scale.setScalar(baseScale);
      group.add(mesh);
      puffs.push({
        mesh,
        mat,
        angle,
        radialDist,
        baseY,
        orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.45 + Math.random() * 0.45),
        bobPhase: Math.random() * Math.PI * 2,
        baseScale,
      });
    }

    this.gasClouds.push({
      group,
      ringMesh,
      ringMat,
      puffs,
      age: 0,
      duration: durationSec,
      radius,
    });
  }

  public spawnPunchImpact(pos: THREE.Vector3, dir: THREE.Vector3, isFinisher: boolean): void {
    const color = isFinisher ? 0x38bdf8 : 0xfde047;
    const maxRadius = isFinisher ? 2.85 : 1.55;
    const sparkCount = isFinisher ? 12 : 6;
    this.spawnRingBurst(pos, color, maxRadius, sparkCount, isFinisher ? 0.36 : 0.24, dir);
  }

  private spawnRingBurst(
    pos: THREE.Vector3,
    colorHex: number,
    maxRadius: number,
    sparkCount: number,
    duration: number,
    dir?: THREE.Vector3,
  ): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    this.parent.add(group);

    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(IMPACT_RING_GEO, ringMat);
    if (dir && Math.abs(dir.y) < 0.9) {
      ring.lookAt(pos.x + dir.x, pos.y + dir.y, pos.z + dir.z);
    }
    group.add(ring);

    const sparkMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sparks: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3 }> = [];
    for (let i = 0; i < sparkCount; i++) {
      const mesh = new THREE.Mesh(SPARK_GEO, sparkMat);
      const a = (i / Math.max(1, sparkCount)) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = 2.6 + Math.random() * 3.8;
      _dir.set(
        Math.cos(a) * spd + (dir ? dir.x * 2.0 : 0),
        1.0 + Math.random() * 2.8,
        Math.sin(a) * spd + (dir ? dir.z * 2.0 : 0),
      );
      group.add(mesh);
      sparks.push({ mesh, vel: _dir.clone() });
    }

    this.bursts.push({
      group,
      ring,
      ringMat,
      sparks,
      sparkMat,
      age: 0,
      duration,
      maxRadius,
    });
  }

  public update(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.age += dt;
      const t = tr.age / tr.duration;
      if (t >= 1) {
        this.parent.remove(tr.mesh);
        tr.mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        tr.mat.opacity = 0.45 * (1 - t);
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      const t = THREE.MathUtils.clamp(p.age / p.duration, 0, 1);
      p.group.position.lerpVectors(p.start, p.end, t);
      p.group.rotation.z += dt * p.spinSpeed;
      if (t >= 1) {
        this.parent.remove(p.group);
        for (const m of p.mats) m.dispose();
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const t = b.age / b.duration;
      if (t >= 1) {
        this.parent.remove(b.group);
        b.ringMat.dispose();
        b.sparkMat.dispose();
        this.bursts.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 2);
      b.ring.scale.setScalar(0.35 + ease * b.maxRadius);
      b.ringMat.opacity = 0.9 * (1 - t);
      b.sparkMat.opacity = 0.96 * (1 - t);
      for (const sp of b.sparks) {
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.vel.y -= 9.8 * dt;
        sp.mesh.scale.setScalar(Math.max(0.1, 1 - t * 0.85));
      }
    }

    for (let i = this.bodyArcs.length - 1; i >= 0; i--) {
      const arc = this.bodyArcs[i];
      arc.age += dt;
      const t = arc.age / arc.duration;
      if (t >= 1) {
        this.parent.remove(arc.group);
        for (const b of arc.bolts) b.mat.dispose();
        this.bodyArcs.splice(i, 1);
        continue;
      }
      for (const b of arc.bolts) {
        b.mat.opacity = 0.95 * (1 - t);
      }
    }

    for (let i = this.gasClouds.length - 1; i >= 0; i--) {
      const c = this.gasClouds[i];
      c.age += dt;
      const t = c.age / c.duration;
      if (t >= 1) {
        this.parent.remove(c.group);
        c.ringMat.dispose();
        for (const p of c.puffs) p.mat.dispose();
        this.gasClouds.splice(i, 1);
        continue;
      }
      const fadeIn = THREE.MathUtils.clamp(c.age / 0.22, 0, 1);
      const fadeOut = THREE.MathUtils.clamp((c.duration - c.age) / 0.55, 0, 1);
      const alphaEnv = fadeIn * fadeOut;

      c.ringMesh.scale.setScalar(c.radius * (0.94 + Math.sin(c.age * 3.5) * 0.04));
      c.ringMat.opacity = 0.36 * alphaEnv;

      for (const p of c.puffs) {
        p.angle += p.orbitSpeed * dt;
        const bob = Math.sin(c.age * 2.6 + p.bobPhase) * 0.22;
        p.mesh.position.set(
          Math.cos(p.angle) * p.radialDist,
          p.baseY + bob,
          Math.sin(p.angle) * p.radialDist,
        );
        p.mesh.rotation.y += dt * 0.7;
        const swell = p.baseScale * (0.85 + 0.28 * Math.sin(c.age * 2.2 + p.bobPhase));
        p.mesh.scale.setScalar(swell * (0.65 + 0.35 * fadeIn));
        p.mat.opacity = 0.44 * alphaEnv;
      }
    }
  }

  public dispose(): void {
    this.setGrappleCable(false);
    if (this.grappleGroup) {
      this.parent.remove(this.grappleGroup);
      this.grappleGroup = null;
    }
    this.grappleCableMat?.dispose();
    this.grappleCableMat = null;
    this.grappleHookMat?.dispose();
    this.grappleHookMat = null;

    for (const tr of this.tracers) {
      this.parent.remove(tr.mesh);
      tr.mat.dispose();
    }
    this.tracers.length = 0;

    for (const p of this.projectiles) {
      this.parent.remove(p.group);
      for (const m of p.mats) m.dispose();
    }
    this.projectiles.length = 0;

    for (const b of this.bursts) {
      this.parent.remove(b.group);
      b.ringMat.dispose();
      b.sparkMat.dispose();
    }
    this.bursts.length = 0;

    for (const a of this.bodyArcs) {
      this.parent.remove(a.group);
      for (const b of a.bolts) b.mat.dispose();
    }
    this.bodyArcs.length = 0;

    for (const c of this.gasClouds) {
      this.parent.remove(c.group);
      c.ringMat.dispose();
      for (const p of c.puffs) p.mat.dispose();
    }
    this.gasClouds.length = 0;
  }
}
