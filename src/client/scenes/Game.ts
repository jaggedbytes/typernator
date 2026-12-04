import * as Phaser from 'phaser';
import { FUSE_SECONDS, type Block, type PlaySnapshot } from '../../shared/play/session';
import { playStore } from '../session';
import { setActiveBlockAim } from '../ui/aim';
import { paintBankHealth } from '../ui/word-bank';

const BLOCK_WIDTH = 96;
const BLOCK_HEIGHT = 36;

type Shard = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  life: number;
  spin: number;
  color: number;
};

export class Game extends Phaser.Scene {
  private graphics?: Phaser.GameObjects.Graphics;
  private unsubscribe?: () => void;
  private lastTime = 0;
  private shards: Shard[] = [];

  constructor() {
    super('Game');
  }

  create() {
    this.graphics = this.add.graphics();
    this.cameras.main.setBackgroundColor(0x171a22);
    const draw = () => {
      const top = (document.getElementById('hud')?.offsetHeight ?? 36) + 16;
      this.drawBlocks(playStore.get(), this.scale.width, this.scale.height, top);
    };
    this.unsubscribe = playStore.subscribe(draw);
    this.scale.on('resize', draw);
    this.events.once('shutdown', () => {
      this.unsubscribe?.();
      this.scale.off('resize', draw);
    });
    draw();
  }

  override update(time: number) {
    const previous = this.lastTime || time;
    this.lastTime = time;
    const dt = Math.min(0.05, (time - previous) / 1000);
    const step = playStore.advance(dt);
    const width = this.scale.width;
    const height = this.scale.height;
    const top = (document.getElementById('hud')?.offsetHeight ?? 36) + 16;
    const bank = document.getElementById('word-bank');
    if (bank) paintBankHealth(bank, step.snapshot);
    for (const breach of step.breaches) {
      const center = rainCenter(breach.lane, breach.columns, 1, width, height, top);
      this.burst(center.x, center.y);
    }
    this.stepShards(dt, width, height);
    this.drawBlocks(step.snapshot, width, height, top);
  }

  private burst(x: number, y: number) {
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
        spin: angle,
        color: index % 3 === 0 ? 0xffc857 : 0xff8a70,
      });
    }
  }

  private stepShards(dt: number, width: number, height: number) {
    this.shards = this.shards.flatMap((shard) => {
      const life = shard.life - dt;
      const x = shard.x + shard.vx * dt;
      const y = shard.y + shard.vy * dt;
      const gone = life <= 0 || x < -40 || x > width + 40 || y < -40 || y > height + 40;
      if (gone) return [];
      return [{ ...shard, x, y, life, vy: shard.vy + 420 * dt, spin: shard.spin + dt * 6 }];
    });
  }

  private drawBlocks(snapshot: PlaySnapshot, width: number, height: number, top: number) {
    const graphics = this.graphics;
    if (!graphics) return;

    graphics.clear();

    let nextAim: { cx: number; cy: number; width: number; gameWidth: number; gameHeight: number } | null = null;
    snapshot.blocks.forEach((block, index) => {
      const progress = Math.min(1, Math.max(0, block.progress));
      const center = rainCenter(block.lane, block.columns, progress, width, height, top);
      const x = center.x - BLOCK_WIDTH / 2;
      const y = center.y - BLOCK_HEIGHT / 2;
      const aimed = index === snapshot.aim && snapshot.status === 'play';
      if (aimed) {
        nextAim = {
          cx: center.x,
          cy: center.y,
          width: BLOCK_WIDTH,
          gameWidth: width,
          gameHeight: height,
        };
      }
      this.drawBlock(graphics, block, x, y, aimed);
    });
    this.drawShards(graphics);
    setActiveBlockAim(snapshot.status === 'play' ? nextAim : null);
  }

  private drawShards(graphics: Phaser.GameObjects.Graphics) {
    for (const shard of this.shards) {
      graphics.save();
      graphics.translateCanvas(shard.x, shard.y);
      graphics.rotateCanvas(shard.spin);
      graphics.fillStyle(shard.color, Math.max(0.45, shard.life));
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
    graphics.fillStyle(aimed ? 0xffc857 : 0xd85a4a, 1);
    graphics.fillRect(x, y, BLOCK_WIDTH, BLOCK_HEIGHT);
    if (aimed) {
      graphics.lineStyle(2, 0xfff6d8, 1);
      graphics.strokeRect(x, y, BLOCK_WIDTH, BLOCK_HEIGHT);
    }
    graphics.fillStyle(0x14171f, 1);
    const remain = block.maxHp === 0 ? 0 : block.hp / block.maxHp;
    graphics.fillRect(x + 6, y + BLOCK_HEIGHT - 9, Math.round((BLOCK_WIDTH - 12) * remain), 4);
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
