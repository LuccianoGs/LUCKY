/* global NodeJS */
import { Directive, HostListener, Input, OnDestroy, output } from '@angular/core'

@Directive({
  selector: '[shortClick], [longClick]',
  standalone: true,
})
export class LongClickDirective implements OnDestroy {
  private downTimeout: NodeJS.Timeout
  private done = false
  private touchInProgress = false

  @Input() public duration = 350

  public readonly longClick = output<MouseEvent | TouchEvent>()
  public readonly shortClick = output<MouseEvent | KeyboardEvent | TouchEvent>()

  @HostListener('keyup.enter', ['$event'])
  public onEnter(event: KeyboardEvent) {
    this.shortClick.emit(event)
  }

  @HostListener('mouseup', ['$event'])
  public onMouseUp(event: MouseEvent): void {
    if (!this.touchInProgress) {
      clearTimeout(this.downTimeout)
      if (!this.done) {
        this.done = true
        this.shortClick.emit(event)
      }
    }
  }

  @HostListener('touchend', ['$event'])
  public onTouchEnd(event: TouchEvent): void {
    clearTimeout(this.downTimeout)

    if (event.cancelable) {
      event.preventDefault()
    }

    if (!this.done) {
      this.done = true
      this.shortClick.emit(event)
    }

    setTimeout(() => {
      this.touchInProgress = false
    }, 50)
  }

  @HostListener('touchstart', ['$event'])
  @HostListener('mousedown', ['$event'])
  public onMouseDown(event: MouseEvent | TouchEvent): void {
    if (event instanceof TouchEvent) {
      this.touchInProgress = true
      this.done = false

      if (event.cancelable) {
        event.preventDefault()
      }

      this.downTimeout = setTimeout(() => {
        if (!this.done) {
          this.done = true
          this.longClick.emit(event)
        }
      }, this.duration)
      return
    }

    if (event instanceof MouseEvent) {
      if (!this.touchInProgress) {
        if (event.button === 0) {
          this.done = false
          this.downTimeout = setTimeout(() => {
            if (!this.done) {
              this.done = true
              this.longClick.emit(event)
            }
          }, this.duration)
        }
      }
    }
  }

  @HostListener('mousemove', ['$event'])
  @HostListener('touchmove', ['$event'])
  public onMouseMove(): void {
    this.done = true
    clearTimeout(this.downTimeout)
  }

  public ngOnDestroy() {
    clearTimeout(this.downTimeout)
    this.touchInProgress = false
  }
}
