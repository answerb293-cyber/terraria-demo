const PREVENT_DEFAULT_CODES = new Set<string>([
  'Space',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Tab',
]);

export class InputManager {
  readonly canvas: HTMLCanvasElement;

  mouseLeft = false;
  mouseRight = false;
  mouseLeftJustPressed = false;
  mouseRightJustPressed = false;
  wheelDelta = 0;
  mouseScreenX = 0;
  mouseScreenY = 0;

  private readonly keysDown: Set<string> = new Set();
  private readonly keysPressed: Set<string> = new Set();

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    // Text-entry widgets own their keystrokes: typing W/A/S/D/E/Space/Ctrl in
    // the crafting search box must never move, jump or open the inventory.
    // Escape still falls through so the game can close its own overlays.
    const target = event.target;
    if (target instanceof HTMLElement) {
      const isTextEntry =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target.isContentEditable;
      if (isTextEntry && event.code !== 'Escape') {
        return;
      }
    }
    if (PREVENT_DEFAULT_CODES.has(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) {
      this.keysPressed.add(event.code);
    }
    this.keysDown.add(event.code);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.keysDown.delete(event.code);
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = event.clientX - rect.left;
    this.mouseScreenY = event.clientY - rect.top;
  };

  private readonly handleMouseDown = (event: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = event.clientX - rect.left;
    this.mouseScreenY = event.clientY - rect.top;
    if (event.button === 0) {
      if (!this.mouseLeft) {
        this.mouseLeftJustPressed = true;
      }
      this.mouseLeft = true;
    } else if (event.button === 2) {
      event.preventDefault();
      if (!this.mouseRight) {
        this.mouseRightJustPressed = true;
      }
      this.mouseRight = true;
    }
  };

  private readonly handleMouseUp = (event: MouseEvent): void => {
    if (event.button === 0) {
      this.mouseLeft = false;
    } else if (event.button === 2) {
      this.mouseRight = false;
    }
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const direction = event.deltaY > 0 ? 1 : event.deltaY < 0 ? -1 : 0;
    this.wheelDelta += direction;
  };

  private readonly handleContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  private readonly handleBlur = (): void => {
    this.keysDown.clear();
    this.keysPressed.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.mouseLeftJustPressed = false;
    this.mouseRightJustPressed = false;
    this.wheelDelta = 0;
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('mouseup', this.handleMouseUp);
    canvas.addEventListener('mousemove', this.handleMouseMove);
    canvas.addEventListener('mousedown', this.handleMouseDown);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  isDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  wasPressed(code: string): boolean {
    return this.keysPressed.has(code);
  }

  endFrame(): void {
    this.keysPressed.clear();
    this.mouseLeftJustPressed = false;
    this.mouseRightJustPressed = false;
    this.wheelDelta = 0;
  }

  destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.handleBlur();
  }
}
