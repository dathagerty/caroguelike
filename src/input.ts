import type { CarInput } from './physics';

const HELD: Record<string, 'left' | 'right' | 'gas' | 'brake' | 'hand'> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'hand',
};

export class Input {
  private keys = new Set<string>();
  private touch = new Map<number, string>();
  private padHand = false;
  /** While true, driving keys don't scroll or press buttons. */
  driving = false;
  onKey: (code: string) => void = () => {};

  constructor(pads: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (this.driving && HELD[e.code]) e.preventDefault();
      if (HELD[e.code]) this.keys.add(HELD[e.code]);
      if (!e.repeat) this.onKey(e.code);
    });
    addEventListener('keyup', (e) => { if (HELD[e.code]) { this.keys.delete(HELD[e.code]); if (this.driving) e.preventDefault(); } });
    addEventListener('blur', () => this.clear());

    const find = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest('[data-pad]') as HTMLElement | null)?.dataset.pad;
    const paint = () => pads.querySelectorAll<HTMLElement>('[data-pad]').forEach((b) => b.classList.toggle('on', [...this.touch.values()].includes(b.dataset.pad!)));
    pads.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const p = find(e.clientX, e.clientY);
      if (p) this.touch.set(e.pointerId, p);
      paint();
    });
    // Thumbs slide between left and right without lifting.
    addEventListener('pointermove', (e) => {
      if (!this.touch.has(e.pointerId)) return;
      const p = find(e.clientX, e.clientY);
      if (p) this.touch.set(e.pointerId, p);
      paint();
    });
    const up = (e: PointerEvent) => { if (this.touch.delete(e.pointerId)) paint(); };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    pads.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  clear() { this.keys.clear(); this.touch.clear(); }

  read(): CarInput {
    const on = (k: string) => this.keys.has(k) || [...this.touch.values()].includes(k);
    const out: CarInput = {
      throttle: on('gas') ? 1 : 0, brake: on('brake') ? 1 : 0,
      steer: (on('right') ? 1 : 0) - (on('left') ? 1 : 0), handbrake: on('hand'),
    };
    const g = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
    if (g) {
      const x = g.axes[0];
      if (Math.abs(x) > 0.12) out.steer = Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88);
      out.throttle = Math.max(out.throttle, g.buttons[7].value);
      out.brake = Math.max(out.brake, g.buttons[6].value);
      this.padHand = g.buttons[0].pressed || g.buttons[5].pressed;
      out.handbrake ||= this.padHand;
    }
    return out;
  }
}
