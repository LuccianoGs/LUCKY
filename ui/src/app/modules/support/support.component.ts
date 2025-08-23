import { NgClass } from '@angular/common'
import { Component } from '@angular/core'
import { TranslatePipe } from '@ngx-translate/core'

import { environment } from '@/environments/environment'

@Component({
  templateUrl: './support.component.html',
  standalone: true,
  imports: [
    NgClass,
    TranslatePipe,
  ],
})
export class SupportComponent {
  private swaggerEndpoint = '/swagger'
  public showFields = {
    general: true,
    dev: true,
  }

  public get swaggerUrl(): string {
    // In development mode, point to the backend server directly
    if (!environment.production) {
      return `${environment.api.origin}${this.swaggerEndpoint}`
    }

    return this.swaggerEndpoint
  }

  public toggleSection(section: string) {
    this.showFields[section] = !this.showFields[section]
  }
}
