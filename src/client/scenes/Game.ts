import * as Phaser from 'phaser';
import {
  blocksForLevel,
  FORM_SECONDS,
  FORM_SETTLE_SECONDS,
  FUSE_SECONDS,
  type Block,
  type PlaySnapshot,
} from '../../shared/play/session';
import { SUPER_LENGTH } from '../../shared/words/pick-bank';
import explodeSound from '../assets/explode.wav';
import navigateSound from '../assets/navigate.wav';
import { playStore } from '../session';
import { onMissileHit, rememberBlockBottom, setActiveBlockAim, type Aim } from '../ui/aim';
import { playSound, primeSound } from '../ui/sound';
import { hasStarted, isArchivePreviewVisible, isInstructionsVisible } from '../ui/start-screen';
import { paintGlossary } from '../ui/glossary';
import { measureReadySeconds, paintVictoryWord } from '../ui/victory-word';
import { noteBoardExploded, paintBankHealth } from '../ui/word-bank';

primeSound(explodeSound);

export function showArchivePreview(): void {
  window.dispatchEvent(new Event('typernator:show-archive-preview'));
}

const BLOCK_WIDTH = 96;
const BLOCK_HEIGHT = 36;

const SCORE_PILL_HEIGHT = 16;
const SCORE_PILL_GAP = 8;
const SHAKE_SECONDS = 0.2;
const OVERKILL_SHAKE_SECONDS = 0.34;
const DOT_RADIUS = 4.2;
const PULSE_SECONDS = 3.2;
const PULSE_FLOOR = 0.22;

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
  private revealArmed = false;
  private introArmed = true;
  private revealUntil = 0;
  private trackedWave = 0;
  private introDot?: HTMLElement;
  private introShown = false;
  private awaitClear = false;
  private sawDebris = false;
  private clearSince = 0;
  private unsubscribeHit?: () => void;

  private get elementScale(): number {
    return Math.min(1, this.scale.width / 480);
  }

  private get blockWidth(): number {
    const mobileScale = this.scale.width <= 480 ? 0.7 : 1;
    return BLOCK_WIDTH * this.elementScale * mobileScale;
  }

  private get blockHeight(): number {
    const mobileScale = this.scale.width <= 480 ? 0.95 : 1;
    return BLOCK_HEIGHT * this.elementScale * mobileScale;
  }

  private get dotRadius(): number {
    return DOT_RADIUS * this.elementScale;
  }

  private get scorePillWidth(): number {
    return this.blockWidth / 3;
  }

  private get scorePillHeight(): number {
    return SCORE_PILL_HEIGHT * this.elementScale;
  }

  private get scorePillGap(): number {
    return SCORE_PILL_GAP * this.elementScale;
  }

  constructor() {
    super('Game');
  }

  showArchivePreview(): void {
    const top = (document.getElementById('hud')?.offsetHeight ?? 36) + 16;
    this.syncIntroDot(true, this.scale.width, this.scale.height, top);
  }

  create() {
    const refreshArchivePreview = () => this.showArchivePreview();
    window.addEventListener('typernator:show-archive-preview', refreshArchivePreview);
    this.graphics = this.add.graphics();
    this.cameras.main.setBackgroundColor(0x171a22);
    const draw = () => {
      document.getElementById('app')?.style.setProperty('--game-element-scale', String(this.elementScale));
      const next = playStore.get();
      this.noteBreaks(this.prior, next);
      this.prior = next;
      const top = (document.getElementById('hud')?.offsetHeight ?? 36) + 16;
      this.drawBlocks(next, this.scale.width, this.scale.height, top);
    };
    this.unsubscribe = playStore.subscribe(draw);
    this.cameras.main.roundPixels = this.scale.width > 480;
    const resize = () => {
      this.cameras.main.roundPixels = this.scale.width > 480;
      draw();
    };
    this.unsubscribeHit = onMissileHit((hit) => {
      const point = this.screenToGame(hit.x, hit.y);
      const dir = this.hitVector(hit.dx, hit.dy);
      if (hit.blockId !== null) {
        this.impacts.set(hit.blockId, dir);
        this.kick(hit.blockId);
      }
      this.spark(point.x, point.y, dir);
    });
    const selectBlock = (pointer: Phaser.Input.Pointer) => {
      const snapshot = playStore.get();
      if (
        !hasStarted() ||
        isInstructionsVisible() ||
        snapshot.status !== 'play' ||
        snapshot.letterLength === SUPER_LENGTH ||
        document.querySelector('.archive-dialog:not([hidden]), .leaderboard-dialog:not([hidden])')
      ) return;

      const width = this.scale.width;
      const height = this.scale.height;
      const top = (document.getElementById('hud')?.offsetHeight ?? 36) + 16;
      let selectedIndex = -1;
      let nearest = Number.POSITIVE_INFINITY;
      snapshot.blocks.forEach((block, index) => {
        if (block.doomed) return;
        const progress = Math.min(1, Math.max(0, block.progress));
        const center = rainCenter(block.lane, block.columns, progress, width, height, top);
        const dx = pointer.x - center.x;
        const dy = pointer.y - center.y;
        if (
          Math.abs(dx) > this.blockWidth / 2 + 8 * this.elementScale ||
          Math.abs(dy) > this.blockHeight / 2 + 8 * this.elementScale
        ) return;
        const distance = dx * dx + dy * dy;
        if (distance >= nearest) return;
        nearest = distance;
        selectedIndex = index;
      });
      if (selectedIndex < 0 || selectedIndex === snapshot.aim) return;
      playStore.aimAt(selectedIndex);
      playSound(navigateSound);
    };
    this.input.on('pointerdown', selectBlock);
    this.scale.on('resize', resize);
    this.events.once('shutdown', () => {
      this.unsubscribe?.();
      this.unsubscribeHit?.();
      this.input.off('pointerdown', selectBlock);
      this.scale.off('resize', resize);
      this.introDot?.remove();
      window.removeEventListener('typernator:show-archive-preview', refreshArchivePreview);
    });
    draw();
  }

  override update(time: number) {
    const previous = this.lastTime || time;
    this.lastTime = time;
    const width = this.scale.width;
    const height = this.scale.height;
    const top = (document.getElementById('hud')?.offsetHeight ?? 36) + 16;
    const waiting = playStore.get();
    if (
      document.querySelector('.archive-dialog:not([hidden])') ||
      document.querySelector('.leaderboard-dialog:not([hidden])')
    ) {
      this.drawBlocks(waiting, width, height, top);
      return;
    }
    if (!hasStarted() || waiting.status === 'over') {
      this.drawBlocks(waiting, width, height, top);
      return;
    }
    if (this.introArmed && waiting.status === 'play') this.armReveal();
    const dt = Math.min(0.05, (time - previous) / 1000);
    const holding = waiting.status === 'play' && this.revealUntil > time;
    const step = holding ? { snapshot: playStore.get(), breaches: [] } : playStore.advance(dt);
    let snapshot = step.snapshot;
    if (snapshot.status === 'bonus' && snapshot.lastShot.length > 0) {
      playStore.tuneBonus(measureReadySeconds(snapshot.lastShot));
      snapshot = playStore.get();
    }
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
      if (next.hp < prev.hp) this.chip(center.x, center.y + this.blockHeight / 2, this.impacts.get(id));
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

  private syncReveal(snapshot: PlaySnapshot) {
    const restarted = snapshot.status === 'play' && snapshot.wave < this.trackedWave;
    if (snapshot.status === 'over') {
      this.revealUntil = 0;
      this.revealArmed = false;
      this.introArmed = true;
    } else if (restarted || (this.revealArmed && snapshot.status === 'play')) {
      this.armReveal();
    } else if (snapshot.status === 'bonus') {
      this.revealArmed = true;
    }
    this.trackedWave = snapshot.wave;
  }

  private armReveal() {
    if (this.revealUntil > this.lastTime) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const span = reduce ? 0 : (FORM_SECONDS + FORM_SETTLE_SECONDS) * 1000;
    this.revealUntil = this.lastTime + span;
    this.revealArmed = false;
    this.introArmed = false;
  }

  private formProgress(snapshot: PlaySnapshot): number {
    if (snapshot.status === 'bonus') return 0;
    if (snapshot.status !== 'play' || this.revealUntil <= this.lastTime) return 1;
    const elapsed = this.lastTime - (this.revealUntil - (FORM_SECONDS + FORM_SETTLE_SECONDS) * 1000);
    return easeOut(Math.min(1, Math.max(0, elapsed / (FORM_SECONDS * 1000))));
  }

  private blockForm(block: Block): number {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 1;
    const elapsed = FORM_SECONDS + FORM_SETTLE_SECONDS - block.forming;
    if (elapsed >= FORM_SECONDS) return 1;
    return easeOut(Math.min(1, Math.max(0, elapsed / FORM_SECONDS)));
  }

  private dotPulse(): number {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 1;
    const cycle = (this.lastTime % (PULSE_SECONDS * 1000)) / (PULSE_SECONDS * 1000);
    const wave = 0.5 - 0.5 * Math.cos(cycle * Math.PI * 2);
    return PULSE_FLOOR + (1 - PULSE_FLOOR) * wave;
  }

  private drawBlocks(snapshot: PlaySnapshot, width: number, height: number, top: number) {
    const graphics = this.graphics;
    if (!graphics) return;

    this.syncReveal(snapshot);
    const intro = !hasStarted() || snapshot.status === 'over';
    this.syncIntroDot(intro || isArchivePreviewVisible(), width, height, top);
    if (snapshot.status === 'over') {
      this.clearPlayfield();
      setActiveBlockAim(null);
      return;
    }
    graphics.clear();

    const preview = snapshot.status === 'bonus';
    const shown = preview ? blocksForLevel(snapshot.wave + 1) : snapshot.blocks;
    const boardForm = intro ? 0 : this.formProgress(snapshot);
    const pulse = preview || intro ? this.dotPulse() : 1;
    let nextAim: Aim | null = null;
    shown.forEach((block, index) => {
      const progress = Math.min(1, Math.max(0, block.progress));
      const center = rainCenter(block.lane, block.columns, progress, width, height, top);
      const x = center.x - this.blockWidth / 2;
      const y = center.y - this.blockHeight / 2;
      const playing = snapshot.status === 'play' && !intro && !block.doomed;
      const aimed = playing && (snapshot.letterLength === SUPER_LENGTH || index === snapshot.aim);
      const form = block.forming > 0 ? this.blockForm(block) : boardForm;
      const alpha = block.forming > 0 ? 1 : pulse;
      if (aimed) {
        nextAim = {
          cx: center.x,
          cy: center.y,
          width: this.blockWidth,
          height: this.blockHeight,
          gameWidth: width,
          gameHeight: height,
        };
      }
      rememberBlockBottom(block.id, center.x, center.y + this.blockHeight / 2, width, height);
      const sway = this.shakeOffset(block.id);
      if (form >= 1) {
        this.drawBlock(graphics, block, x + sway.x, y + sway.y, aimed);
        this.paintTotal(block, x + sway.x, y + sway.y);
      } else {
        this.drawForming(graphics, block, x + sway.x, y + sway.y, form, aimed, alpha);
        this.totals.get(block.id)?.setVisible(false);
      }
      this.paintHp(block, x + sway.x, y + sway.y, form, alpha);
    });
    for (const [id, label] of this.totals) {
      if (shown.some((block) => block.id === id)) continue;
      label.destroy();
      this.totals.delete(id);
    }
    for (const [id, label] of this.hpLabels) {
      if (shown.some((block) => block.id === id)) continue;
      label.destroy();
      this.hpLabels.delete(id);
    }
    this.drawShards(graphics);
    setActiveBlockAim(snapshot.status === 'play' && !intro ? nextAim : null);
  }

  private clearPlayfield() {
    this.graphics?.clear();
    this.shards = [];
    for (const label of this.hpLabels.values()) label.setVisible(false);
    for (const label of this.totals.values()) label.setVisible(false);
  }

  private syncIntroDot(show: boolean, width: number, height: number, top: number) {
    const dot = this.introDot ?? this.createIntroDot();
    if (!dot) return;
    if (!show) {
      if (!this.introShown) return;
      this.introShown = false;
      dot.classList.remove('is-shown');
      dot.hidden = true;
      return;
    }
    if (!this.placeIntroDot(dot, width, height, top)) return;
    dot.hidden = false;
    if (this.introShown) return;
    dot.classList.remove('is-shown');
    void dot.offsetWidth;
    dot.classList.add('is-shown');
    this.introShown = true;
  }

  private createIntroDot(): HTMLElement | undefined {
    const host = document.getElementById('app');
    const opening = blocksForLevel(1)[0];
    if (!host || !opening) return undefined;
    const dot = document.createElement('div');
    dot.className = 'level-preview';
    dot.hidden = true;
    dot.setAttribute('aria-hidden', 'true');
    const mark = document.createElement('span');
    mark.className = 'level-preview-dot';
    const hp = document.createElement('span');
    hp.className = 'level-preview-hp';
    hp.textContent = String(opening.hp);
    dot.append(mark, hp);
    host.append(dot);
    this.introDot = dot;
    return dot;
  }

  private placeIntroDot(dot: HTMLElement, width: number, height: number, top: number): boolean {
    const opening = blocksForLevel(1)[0];
    const canvas = document.querySelector('#game-container canvas');
    const app = document.getElementById('app');
    if (!opening || !(canvas instanceof HTMLCanvasElement) || !app || width === 0 || height === 0) return false;
    const center = rainCenter(opening.lane, opening.columns, 0, width, height, top);
    const bounds = canvas.getBoundingClientRect();
    const host = app.getBoundingClientRect();
    const scale = (bounds.width / width) * this.elementScale;
    const radius = this.dotRadius * (bounds.width / width);
    const mark = dot.querySelector('.level-preview-dot');
    const hp = dot.querySelector('.level-preview-hp');
    if (mark instanceof HTMLElement) {
      mark.style.width = `${radius * 2}px`;
      mark.style.height = `${radius * 2}px`;
    }
    if (hp instanceof HTMLElement) {
      hp.style.marginTop = `${7 * scale}px`;
      hp.style.fontSize = `${18 * scale}px`;
    }
    const x = bounds.left - host.left + (center.x / width) * bounds.width;
    const y = bounds.top - host.top + (center.y / height) * bounds.height;
    dot.style.left = `${x}px`;
    dot.style.top = `${y}px`;
    dot.style.transform = `translate(-50%, ${-radius}px)`;
    return true;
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

  private drawForming(
    graphics: Phaser.GameObjects.Graphics,
    block: Block,
    x: number,
    y: number,
    form: number,
    aimed: boolean,
    alpha: number
  ) {
    const cx = x + this.blockWidth / 2;
    const cy = y + this.blockHeight / 2;
    const width = this.dotRadius * 2 + (this.blockWidth - this.dotRadius * 2) * form;
    const height = this.dotRadius * 2 + (this.blockHeight - this.dotRadius * 2) * form;
    const fill = mixColor(0xffffff, aimed ? 0xd85a4a : 0xffc857, form);
    graphics.fillStyle(fill, alpha);
    graphics.fillRoundedRect(cx - width / 2, cy - height / 2, width, height, this.dotRadius * (1 - form));
    if (form <= 0) return;
    const remain = block.maxHp === 0 ? 0 : block.hp / block.maxHp;
    const inset = 6 * this.elementScale;
    const barWidth = Math.round(Math.max(0, width - inset * 2) * remain);
    if (barWidth <= 0) return;
    graphics.fillStyle(0x14171f, form);
    graphics.fillRect(cx - width / 2 + inset, cy + height / 2 - 9 * this.elementScale, barWidth, 4 * this.elementScale);
  }

  private drawBlock(graphics: Phaser.GameObjects.Graphics, block: Block, x: number, y: number, aimed: boolean) {
    if (block.fuse > 0) {
      const heat = 1 - Math.min(1, block.fuse / FUSE_SECONDS);
      const pulse = 0.5 + 0.5 * Math.sin(block.fuse * 16);
      graphics.fillStyle(0xff4d4d, 0.22 + heat * 0.38 + pulse * 0.16);
      const scale = this.elementScale;
      graphics.fillRect(x - 10 * scale, y - 10 * scale, this.blockWidth + 20 * scale, this.blockHeight + 20 * scale);
      graphics.fillStyle(0xfff6d8, 0.3 + heat * 0.45);
      graphics.fillRect(x - 4 * scale, y - 4 * scale, this.blockWidth + 8 * scale, this.blockHeight + 8 * scale);
    }
    graphics.fillStyle(aimed || block.doomed ? 0xd85a4a : 0xffc857, 1);
    graphics.fillRect(x, y, this.blockWidth, this.blockHeight);
    if (aimed) {
      graphics.lineStyle(2 * this.elementScale, 0xfff6d8, 1);
      graphics.strokeRect(x, y, this.blockWidth, this.blockHeight);
      this.drawCaret(graphics, x, y);
    }
    graphics.fillStyle(0x14171f, 1);
    const remain = block.maxHp === 0 ? 0 : block.hp / block.maxHp;
    const scale = this.elementScale;
    graphics.fillRect(
      x + 6 * scale,
      y + this.blockHeight - 9 * scale,
      Math.round((this.blockWidth - 12 * scale) * remain),
      4 * scale,
    );
    if (block.scored > 0) this.drawScorePill(graphics, x, y);
  }

  private drawScorePill(graphics: Phaser.GameObjects.Graphics, x: number, y: number) {
    const left = x + (this.blockWidth - this.scorePillWidth) / 2;
    const top = y - this.scorePillGap - this.scorePillHeight;
    graphics.lineStyle(this.elementScale, 0xffffff, 1);
    graphics.strokeRoundedRect(left, top, this.scorePillWidth, this.scorePillHeight, this.scorePillHeight / 2);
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
          fontSize: `${12 * this.elementScale}px`,
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(0.5, 0.5)
        .setDepth(2);
    if (!current) this.totals.set(block.id, label);
    label.setVisible(true);
    label.setFontSize(12 * this.elementScale);
    label.setText(String(block.scored));
    label.setPosition(x + this.blockWidth / 2, y - this.scorePillGap - this.scorePillHeight / 2);
  }

  private paintHp(block: Block, x: number, y: number, form: number, alpha: number) {
    const mobileScale = this.scale.width <= 480 ? 0.8 : 1;
    const fontSize = 18 * this.elementScale * mobileScale;
    const current = this.hpLabels.get(block.id);
    const label =
      current ??
      this.add
        .text(0, 0, '', {
          fontFamily: 'ui-monospace, Cascadia Code, monospace',
          fontSize: `${fontSize}px`,
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(0.5, 0.5)
        .setDepth(2);
    if (!current) this.hpLabels.set(block.id, label);
    label.setVisible(true);
    label.setFontSize(fontSize);
    label.setAlpha(alpha);
    const cy = y + this.blockHeight / 2;
    const under = cy + this.dotRadius + 16 * this.elementScale;
    label.setText(String(Math.max(0, block.hp)));
    label.setPosition(x + this.blockWidth / 2, under + (cy - under) * form);
    label.setColor(hexColor(mixColor(0xffffff, 0x14171f, form)));
  }

  private drawCaret(graphics: Phaser.GameObjects.Graphics, x: number, y: number) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scale = this.elementScale;
    const pulse = reduce ? 0 : Math.sin(this.lastTime / 160) * 2 * scale;
    const tipX = x - 14 * scale + pulse;
    const tipY = y + this.blockHeight / 2;
    graphics.fillStyle(0xfff6d8, 1);
    graphics.fillTriangle(
      tipX - 8.8 * scale,
      tipY - 6.4 * scale,
      tipX - 8.8 * scale,
      tipY + 6.4 * scale,
      tipX,
      tipY,
    );
  }
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

function mixColor(from: number, to: number, t: number): number {
  const channel = (shift: number) => {
    const start = (from >> shift) & 255;
    const end = (to >> shift) & 255;
    return Math.round(start + (end - start) * t);
  };
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

function hexColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

function rainCenter(lane: number, columns: number, progress: number, width: number, height: number, top: number) {
  const count = Math.max(1, columns);
  const pitch = Math.min(140, (width - 64) / count);
  const origin = width / 2 - ((count - 1) * pitch) / 2;
  const mobileScale = width <= 480 ? 0.95 : 1;
  const blockHeight = BLOCK_HEIGHT * Math.min(1, width / 480) * mobileScale;
  const startOffset = 24 * Math.min(1, width / 480);
  const startY = top + blockHeight / 2 + startOffset;
  const restY = height - blockHeight / 2;
  return {
    x: origin + lane * pitch,
    y: startY + (restY - startY) * progress,
  };
}
