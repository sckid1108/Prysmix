/**
 * A modal card over a dimmed backdrop: the About box, Keys and Make Default.
 * It has no Close button. A click on the backdrop, or Esc (which the shell
 * routes to close()), closes it; clicks inside the card never do, nor does a
 * press that starts inside and is released over the backdrop.
 */
export class Popup {
  private focusBefore: HTMLElement | null = null;
  private pressedOnBackdrop = false;

  /**
   * `shade` is the backdrop holding `dialog`; `inert` is what goes inert
   * underneath while it's open; `focus` takes focus when it opens.
   */
  constructor(
    private readonly shade: HTMLElement,
    private readonly dialog: HTMLDialogElement,
    private readonly inert: HTMLElement,
    private readonly focus: HTMLElement,
  ) {
    shade.addEventListener('pointerdown', (e) => { this.pressedOnBackdrop = e.target === shade; });
    shade.addEventListener('click', (e) => {
      if (this.pressedOnBackdrop && e.target === shade) this.close();
      this.pressedOnBackdrop = false;
    });
  }

  get isOpen(): boolean {
    return !this.shade.hidden;
  }

  open(): void {
    if (this.isOpen) return;
    const active = this.shade.ownerDocument.activeElement;
    this.focusBefore = active instanceof HTMLElement ? active : null;
    this.inert.inert = true;
    this.shade.hidden = false;
    this.dialog.show();
    this.focus.focus();
  }

  close(): void {
    if (!this.isOpen) return;
    this.dialog.close();
    this.shade.hidden = true;
    this.inert.inert = false;
    this.focusBefore?.focus();
    this.focusBefore = null;
  }
}
