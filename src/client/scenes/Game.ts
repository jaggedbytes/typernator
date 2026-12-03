import * as Phaser from 'phaser';
import type { Block } from '../../shared/play/session';
import { playStore } from '../session';
import { setActiveBlockAim } from '../ui/aim';

export class Game extends Phaser.Scene {
  private graphics?: Phaser.GameObjects.Graphics;
  private unsubscribe?: () => void;

  constructor() {
    super('Game');
  }

  create() {
    this.graphics = this.add.graphics();
    this.cameras.main.setBackgroundColor(0x171a22);
    const draw = () => this.drawBlocks();
    this.unsubscribe = playStore.subscribe(draw);
    this.scale.on('resize', draw);
    this.events.once('shutdown', () => {
      this.unsubscribe?.();
      this.scale.off('resize', draw);
    });
    draw();
  }

  private drawBlocks() {
    const graphics = this.graphics;
    if (!graphics) return;

    const blocks = playStore.get().blocks;
    const width = this.scale.width;
    const height = this.scale.height;
    const margin = 28;
    const gap = 8;
    const top = (document.getElementById('hud')?.offsetHeight ?? 36) + 12;
    const available = Math.max(blocks.length * 16, height - top - 16);
    const blockHeight = Math.min(40, (available - gap * Math.max(0, blocks.length - 1)) / Math.max(blocks.length, 1));
    const blockWidth = Math.max(180, Math.min(width - margin * 2, 640));
    const x = Math.round((width - blockWidth) / 2);

    graphics.clear();
    let nextAim: { cx: number; cy: number; width: number; gameWidth: number; gameHeight: number } | null = null;
    blocks.forEach((block, index) => {
      const y = Math.round(top + index * (blockHeight + gap));
      const active = index === blocks.length - 1;
      if (active) {
        nextAim = {
          cx: x + blockWidth / 2,
          cy: y + blockHeight / 2,
          width: blockWidth,
          gameWidth: width,
          gameHeight: height,
        };
      }
      this.drawBlock(graphics, block, x, y, blockWidth, blockHeight, active);
    });
    setActiveBlockAim(nextAim);
  }

  private drawBlock(
    graphics: Phaser.GameObjects.Graphics,
    block: Block,
    x: number,
    y: number,
    width: number,
    height: number,
    active: boolean
  ) {
    graphics.fillStyle(active ? 0xffc857 : 0xd85a4a, 1);
    graphics.fillRect(x, y, width, height);
    graphics.fillStyle(0x14171f, 1);
    const innerWidth = Math.max(0, width - 10);
    const remain = block.maxHp === 0 ? 0 : block.hp / block.maxHp;
    graphics.fillRect(x + 5, y + height - 9, Math.round(innerWidth * remain), 4);
  }
}
