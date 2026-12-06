import * as Phaser from 'phaser';
import { FUSE_SECONDS, type Block, type PlaySnapshot } from '../../shared/play/session';
import { SUPER_LENGTH } from '../../shared/words/pick-bank';
import explodeSound from '../assets/explode.wav';
import { playStore } from '../session';
import { onMissileHit, rememberBlockBottom, setActiveBlockAim, type Aim } from '../ui/aim';
import { playSound, primeSound } from '../ui/sound';
import { hasStarted } from '../ui/start-screen';
import { paintGlossary } from '../ui/glossary';
import { measureReadySeconds, paintVictoryWord } from '../ui/victory-word';
import { noteBoardExploded, paintBankHealth } from '../ui/word-bank';

primeSound(explodeSound);

const BLOCK_WIDTH = 96;
const BLOCK_HEIGHT = 36;
const SCORE_PILL_WIDTH = BLOCK_WIDTH / 3;
const SCORE_PILL_HEIGHT = 16;
const SCORE_PILL_GAP = 8;
const SHAKE_SECONDS = 0.2;
const OVERKILL_SHAKE_SECONDS = 0.34;

type Shard = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  life: number;
  maxLife: number;
  spin: number;
  color: number;
  fall: boolean;
};

type SeenBlock = {
  hp: number;
  scored: number;
  lane: number;
  columns: number;
  progress: number;
};

type Shake = {
  left: number;
  duration: number;
  violent: boolean;
};

export class Game extends Phaser.Scene {
  private graphics?: Phaser.GameObjects.Graphics;
  private unsubscribe?: () => void;
  private lastTime = 0;
  private shards: Shard[] = [];
  private seen = new Map<number, SeenBlock>();
  private shakes = new Map<number, Shake>();
  private impacts = new Map<number, { dx: number; dy: number }>();
  private breaks = new Map<number, number>();
  private totals = new Map<number, Phaser.GameObjects.Text>();
  private hpLabels = new Map<number, Phaser.GameObjects.Text>();
  private prior = playStore.get();
  private awaitClear = false;
  private sawDebris = false;
  private clearSince = 0;
  private unsubscribeHit?: () => void;

  constructor() {
    super('Game');
  }

  create() {
    this.graphics = this.add.graphics();
    this.cameras.main.setBackgroundColor(0x171a22);
    const draw = () => {
      const next = playStore.get();
      this.noteBreaks(this.prior, next);
      this.prior = next;
      const top = (document.getElementById('hud')?.offsetHeight ?? 36) + 16;
      this.drawBlocks(next, this.scale.width, this.scale.height, top);
    };
    this.unsubscribe = playStore.subscribe(draw);
    this.unsubscribeHit = onMissileHit((hit) => {
      const point = this.screenToGame(hit.x, hit.y);
      const dir = this.hitVector(hit.dx, hit.dy);
      if (hit.blockId !== null) {
        this.impacts.set(hit.blockId, dir);
        this.kick(hit.blockId);
      }
      this.spark(point.x, point.y, dir);
    });
    this.scale.on('resize', draw);
    this.events.once('shutdown', () => {
      this.unsubscribe?.();
      this.unsubscribeHit?.();
      this.scale.off('resize', draw);
    });
    draw();
  }

  override update(time: number) {
    const previous = this.lastTime || time;
    this.lastTime = time;
    if (!hasStarted()) return;
    const dt = Math.min(0.05, (time - previous) / 1000);
    const step = playStore.advance(dt);
    let snapshot = step.snapshot;
    if (snapshot.status === 'bonus' && snapshot.lastShot.length > 0) {
      playStore.tuneBonus(measureReadySeconds(snapshot.lastShot));
      snapshot = playStore.get();
    }
    const width = this.scale.width;
    const height = this.scale.height;
    const top = (document.getElementById('hud')?.offsetHeight ?? 36) + 16;
    const bank = document.getElementById('word-bank');
    if (bank) paintBankHealth(bank, snapshot);
    paintVictoryWord(snapshot);
    paintGlossary(snapshot);
    const breached = new Set(step.breaches.map((breach) => breach.id));
    for (const breach of step.breaches) {
      const center = rainCenter(breach.lane, breach.columns, 1, width, height, top);
      this.burst(center.x, center.y);
    }
    this.reactToHits(step.snapshot, breached, width, height, top);
    this.stepShakes(dt);
    this.stepShards(dt, width, height);
    this.drawBlocks(step.snapshot, width, height, top);
    this.finishClear(step.snapshot);
  }

  private finishClear(snapshot: PlaySnapshot) {
    const boardClear = snapshot.status === 'play' && snapshot.blocks.length === 0 && snapshot.bankHp > 0;
    if (!boardClear) {
      this.awaitClear = false;
      this.sawDebris = false;
      return;
    }
    if (!this.awaitClear) {
      this.awaitClear = true;
      this.sawDebris = false;
      this.clearSince = this.lastTime;
    }
    if (this.shards.length > 0) this.sawDebris = true;
    const waited = this.lastTime - this.clearSince;
    const debrisDone = this.sawDebris && this.shards.length === 0;
    const gaveUp = waited > 1600 && this.shards.length === 0;
    if (!debrisDone && !gaveUp) return;
    this.awaitClear = false;
    this.sawDebris = false;
    playStore.startReady();
  }

  private reactToHits(
    snapshot: PlaySnapshot,
    breached: ReadonlySet<number>,
    width: number,
    height: number,
    top: number
  ) {
    let exploded = false;
    for (const [id, prev] of this.seen) {
      if (breached.has(id)) continue;
      const next = snapshot.blocks.find((block) => block.id === id);
      const progress = Math.min(1, Math.max(0, (next ?? prev).progress));
      const center = rainCenter((next ?? prev).lane, (next ?? prev).columns, progress, width, height, top);
      if (!next) {
        const dir = this.impacts.get(id);
        if (dir) this.burstAlong(center.x, center.y, dir);
        else this.burst(center.x, center.y);
        const points = this.breaks.get(id);
        if (points !== undefined && points > 0) this.showScore(center.x, center.y, points, true);
        this.breaks.delete(id);
        this.impacts.delete(id);
        exploded = true;
        continue;
      }
      if (next.hp < prev.hp) this.chip(center.x, center.y + BLOCK_HEIGHT / 2, this.impacts.get(id));
    }
    this.seen = new Map(
      snapshot.blocks.map((block) => [
        block.id,
        { hp: block.hp, scored: block.scored, lane: block.lane, columns: block.columns, progress: block.progress },
      ])
    );
    if (exploded && snapshot.blocks.length === 0) noteBoardExploded();
  }

  private noteBreaks(prior: PlaySnapshot, next: PlaySnapshot) {
    if (prior.status === 'over' || next.wave < prior.wave || next.bankHp !== prior.bankHp) return;
    if (prior.status === 'bonus' && next.status === 'play') return;
    const removed = prior.blocks.filter((block) => !next.blocks.some((entry) => entry.id === block.id));
    const gained = Math.max(0, next.score - prior.score);
    if (removed.length === 0 || gained <= 0) return;
    if (removed.length === 1) {
      const block = removed[0];
      if (block) this.breaks.set(block.id, gained);
      return;
    }
    const carried = removed.reduce((sum, block) => sum + block.scored, 0);
    const extra = Math.max(0, gained - carried);
    const base = Math.floor(extra / removed.length);
    let remainder = extra - base * removed.length;
    for (const block of removed) {
      const bonus = remainder > 0 ? 1 : 0;
      remainder -= bonus;
      const points = block.scored + base + bonus;
      if (points > 0) this.breaks.set(block.id, points);
    }
  }

  private showScore(x: number, y: number, points: number, total = false) {
    const canvas = document.querySelector('#game-container canvas');
    const parent = document.getElementById('game-container');
    if (!(canvas instanceof HTMLCanvasElement) || !parent || this.scale.width === 0 || this.scale.height === 0) return;
    const bounds = canvas.getBoundingClientRect();
    const host = parent.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return;
    const pop = document.createElement('span');
    pop.className = total ? 'score-pop is-total' : 'score-pop';
    pop.textContent = `+${points}`;
    pop.style.left = `${bounds.left - host.left + (x / this.scale.width) * bounds.width}px`;
    pop.style.top = `${bounds.top - host.top + (y / this.scale.height) * bounds.height}px`;
    parent.append(pop);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lift = reduce ? 0 : total ? 52 : 22;
    const animation = pop.animate(
      [
        { transform: 'translate(-50%, -50%)', opacity: 1 },
        { transform: `translate(-50%, calc(-50% - ${lift}px))`, opacity: 0 },
      ],
      { duration: reduce ? 220 : total ? 760 : 480, easing: 'ease-out', fill: 'forwards' }
    );
    void animation.finished.then(
      () => {
        pop.remove();
      },
      () => {
        pop.remove();
      }
    );
  }

  private kick(id: number) {
    const block = playStore.get().blocks.find((entry) => entry.id === id);
    const queued = block?.volleys.reduce((sum, volley) => sum + volley.damage, 0) ?? 0;
    const violent = block !== undefined && block.doomed && queued > block.hp;
    const duration = violent ? OVERKILL_SHAKE_SECONDS : SHAKE_SECONDS;
    this.shakes.set(id, { left: duration, duration, violent });
  }

  private stepShakes(dt: number) {
    for (const [id, shake] of this.shakes) {
      const left = shake.left - dt;
      if (left <= 0) this.shakes.delete(id);
      else this.shakes.set(id, { ...shake, left });
    }
  }

  private screenToGame(x: number, y: number): { x: number; y: number } {
    const canvas = document.querySelector('#game-container canvas');
    if (!(canvas instanceof HTMLCanvasElement) || this.scale.width === 0 || this.scale.height === 0) {
      return { x, y };
    }
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return { x, y };
    return {
      x: ((x - bounds.left) / bounds.width) * this.scale.width,
      y: ((y - bounds.top) / bounds.height) * this.scale.height,
    };
  }

  private burst(x: number, y: number) {
    playSound(explodeSound);
    const pieces = 12;
    for (let index = 0; index < pieces; index += 1) {
      const angle = (Math.PI * 2 * index) / pieces;
      const speed = 150 + (index % 4) * 60;
      this.shards.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 110,
        w: 12 + (index % 4) * 7,
        h: 8 + (index % 3) * 5,
        life: 1.5,
        maxLife: 1.5,
        spin: angle,
        color: index % 3 === 0 ? 0xffc857 : 0xff8a70,
        fall: true,
      });
    }
  }

  private spark(x: number, y: number, dir: { dx: number; dy: number }) {
    this.spray(x, y, dir, 7, 70, 0.38, 0.9, () => 0xffffff, (index) => ({
      w: 2 + (index % 2),
      h: 2 + (index % 2),
    }));
  }

  private chip(x: number, y: number, dir: { dx: number; dy: number } | undefined) {
    this.spray(x, y, dir ?? { dx: 0, dy: 1 }, 5, 110, 0.7, 0.85, (index) => (index % 2 === 0 ? 0xffc857 : 0xd85a4a), (index) => ({
      w: 4 + (index % 3) * 2,
      h: 3 + (index % 2) * 2,
    }));
  }

  private burstAlong(x: number, y: number, dir: { dx: number; dy: number }) {
    playSound(explodeSound);
    this.spray(x, y, dir, 12, 220, 1.2, 1.15, (index) => (index % 3 === 0 ? 0xffc857 : 0xff8a70), (index) => ({
      w: 12 + (index % 4) * 7,
      h: 8 + (index % 3) * 5,
    }));
  }

  private spray(
    x: number,
    y: number,
    dir: { dx: number; dy: number },
    pieces: number,
    speed: number,
    life: number,
    spread: number,
    colorAt: (index: number) => number,
    sizeAt: (index: number) => { w: number; h: number }
  ) {
    const length = Math.hypot(dir.dx, dir.dy) || 1;
    const base = Math.atan2(dir.dy / length, dir.dx / length);
    for (let index = 0; index < pieces; index += 1) {
      const offset = pieces === 1 ? 0 : (index / (pieces - 1) - 0.5) * spread;
      const angle = base + offset;
      const kick = speed * (0.72 + (index % 3) * 0.16);
      const size = sizeAt(index);
      const vx = Math.cos(angle) * kick;
      const vy = Math.sin(angle) * kick;
      this.shards.push({
        x,
        y,
        vx,
        vy,
        w: size.w,
        h: size.h,
        life,
        maxLife: life,
        spin: angle,
        color: colorAt(index),
        fall: false,
      });
    }
  }

  private hitVector(dx: number, dy: number): { dx: number; dy: number } {
    const canvas = document.querySelector('#game-container canvas');
    if (!(canvas instanceof HTMLCanvasElement) || this.scale.width === 0 || this.scale.height === 0) return { dx, dy };
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return { dx, dy };
    return {
      dx: (dx / bounds.width) * this.scale.width,
      dy: (dy / bounds.height) * this.scale.height,
    };
  }

  private stepShards(dt: number, width: number, height: number) {
    this.shards = this.shards.flatMap((shard) => {
      const life = shard.life - dt;
      const x = shard.x + shard.vx * dt;
      const y = shard.y + shard.vy * dt;
      const gone = life <= 0 || x < -40 || x > width + 40 || y < -40 || y > height + 40;
      if (gone) return [];
      return [{ ...shard, x, y, life, vy: shard.fall ? shard.vy + 420 * dt : shard.vy, spin: shard.spin + dt * 6 }];
    });
  }

  private drawBlocks(snapshot: PlaySnapshot, width: number, height: number, top: number) {
    const graphics = this.graphics;
    if (!graphics) return;

    graphics.clear();

    let nextAim: Aim | null = null;
    snapshot.blocks.forEach((block, index) => {
      const progress = Math.min(1, Math.max(0, block.progress));
      const center = rainCenter(block.lane, block.columns, progress, width, height, top);
      const x = center.x - BLOCK_WIDTH / 2;
      const y = center.y - BLOCK_HEIGHT / 2;
      const playing = snapshot.status === 'play' && !block.doomed;
      const aimed = playing && (snapshot.letterLength === SUPER_LENGTH || index === snapshot.aim);
      if (aimed) {
        nextAim = {
          cx: center.x,
          cy: center.y,
          width: BLOCK_WIDTH,
          height: BLOCK_HEIGHT,
          gameWidth: width,
          gameHeight: height,
        };
      }
      rememberBlockBottom(block.id, center.x, center.y + BLOCK_HEIGHT / 2, width, height);
      const sway = this.shakeOffset(block.id);
      this.drawBlock(graphics, block, x + sway.x, y + sway.y, aimed);
      this.paintTotal(block, x + sway.x, y + sway.y);
      this.paintHp(block, x + sway.x, y + sway.y);
    });
    for (const [id, label] of this.totals) {
      if (snapshot.blocks.some((block) => block.id === id)) continue;
      label.destroy();
      this.totals.delete(id);
    }
    for (const [id, label] of this.hpLabels) {
      if (snapshot.blocks.some((block) => block.id === id)) continue;
      label.destroy();
      this.hpLabels.delete(id);
    }
    this.drawShards(graphics);
    setActiveBlockAim(snapshot.status === 'play' ? nextAim : null);
  }

  private shakeOffset(id: number): { x: number; y: number } {
    const shake = this.shakes.get(id);
    if (!shake || shake.left <= 0) return { x: 0, y: 0 };
    const elapsed = shake.duration - shake.left;
    const decay = shake.left / shake.duration;
    if (!shake.violent) return { x: Math.sin(elapsed * 78) * 6 * decay, y: 0 };
    return {
      x: (Math.sin(elapsed * 168) * 18 + Math.sin(elapsed * 97) * 8) * decay,
      y: Math.sin(elapsed * 141 + 1.2) * 11 * decay,
    };
  }

  private drawShards(graphics: Phaser.GameObjects.Graphics) {
    for (const shard of this.shards) {
      graphics.save();
      graphics.translateCanvas(shard.x, shard.y);
      graphics.rotateCanvas(shard.spin);
      graphics.fillStyle(shard.color, Math.max(0, shard.life / shard.maxLife));
      graphics.fillRect(-shard.w / 2, -shard.h / 2, shard.w, shard.h);
      graphics.restore();
    }
  }

  private drawBlock(graphics: Phaser.GameObjects.Graphics, block: Block, x: number, y: number, aimed: boolean) {
    if (block.fuse > 0) {
      const heat = 1 - Math.min(1, block.fuse / FUSE_SECONDS);
      const pulse = 0.5 + 0.5 * Math.sin(block.fuse * 16);
      graphics.fillStyle(0xff4d4d, 0.22 + heat * 0.38 + pulse * 0.16);
      graphics.fillRect(x - 10, y - 10, BLOCK_WIDTH + 20, BLOCK_HEIGHT + 20);
      graphics.fillStyle(0xfff6d8, 0.3 + heat * 0.45);
      graphics.fillRect(x - 4, y - 4, BLOCK_WIDTH + 8, BLOCK_HEIGHT + 8);
    }
    graphics.fillStyle(aimed || block.doomed ? 0xd85a4a : 0xffc857, 1);
    graphics.fillRect(x, y, BLOCK_WIDTH, BLOCK_HEIGHT);
    if (aimed) {
      graphics.lineStyle(2, 0xfff6d8, 1);
      graphics.strokeRect(x, y, BLOCK_WIDTH, BLOCK_HEIGHT);
      this.drawCaret(graphics, x, y);
    }
    graphics.fillStyle(0x14171f, 1);
    const remain = block.maxHp === 0 ? 0 : block.hp / block.maxHp;
    graphics.fillRect(x + 6, y + BLOCK_HEIGHT - 9, Math.round((BLOCK_WIDTH - 12) * remain), 4);
    if (block.scored > 0) this.drawScorePill(graphics, x, y);
  }

  private drawScorePill(graphics: Phaser.GameObjects.Graphics, x: number, y: number) {
    const left = x + (BLOCK_WIDTH - SCORE_PILL_WIDTH) / 2;
    const top = y - SCORE_PILL_GAP - SCORE_PILL_HEIGHT;
    graphics.lineStyle(1, 0xffffff, 1);
    graphics.strokeRoundedRect(left, top, SCORE_PILL_WIDTH, SCORE_PILL_HEIGHT, SCORE_PILL_HEIGHT / 2);
  }

  private paintTotal(block: Block, x: number, y: number) {
    const current = this.totals.get(block.id);
    if (block.scored <= 0) {
      current?.setVisible(false);
      return;
    }
    const label =
      current ??
      this.add
        .text(0, 0, '', {
          fontFamily: 'ui-monospace, Cascadia Code, monospace',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(0.5, 0.5)
        .setDepth(2);
    if (!current) this.totals.set(block.id, label);
    label.setVisible(true);
    label.setText(String(block.scored));
    label.setPosition(x + BLOCK_WIDTH / 2, y - SCORE_PILL_GAP - SCORE_PILL_HEIGHT / 2);
  }

  private paintHp(block: Block, x: number, y: number) {
    const current = this.hpLabels.get(block.id);
    const label =
      current ??
      this.add
        .text(0, 0, '', {
          fontFamily: 'ui-monospace, Cascadia Code, monospace',
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#14171f',
        })
        .setOrigin(0.5, 0.5)
        .setDepth(2);
    if (!current) this.hpLabels.set(block.id, label);
    label.setText(String(Math.max(0, block.hp)));
    label.setPosition(x + BLOCK_WIDTH / 2, y + BLOCK_HEIGHT / 2);
  }

  private drawCaret(graphics: Phaser.GameObjects.Graphics, x: number, y: number) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pulse = reduce ? 0 : Math.sin(this.lastTime / 160) * 2;
    const tipX = x - 14 + pulse;
    const tipY = y + BLOCK_HEIGHT / 2;
    graphics.fillStyle(0xfff6d8, 1);
    graphics.fillTriangle(tipX - 8.8, tipY - 6.4, tipX - 8.8, tipY + 6.4, tipX, tipY);
  }
}

function rainCenter(lane: number, columns: number, progress: number, width: number, height: number, top: number) {
  const count = Math.max(1, columns);
  const pitch = Math.min(140, (width - 64) / count);
  const origin = width / 2 - ((count - 1) * pitch) / 2;
  const startY = top + BLOCK_HEIGHT / 2;
  const restY = height - BLOCK_HEIGHT / 2;
  return {
    x: origin + lane * pitch,
    y: startY + (restY - startY) * progress,
  };
}
