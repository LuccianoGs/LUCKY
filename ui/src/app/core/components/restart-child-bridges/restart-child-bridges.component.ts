import { Component, inject, Input } from '@angular/core'
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap'
import { TranslatePipe, TranslateService } from '@ngx-translate/core'
import { ToastrService } from 'ngx-toastr'
import { firstValueFrom } from 'rxjs'

import { ApiService } from '@/app/core/api.service'

@Component({
  templateUrl: './restart-child-bridges.component.html',
  standalone: true,
  imports: [TranslatePipe],
})
export class RestartChildBridgesComponent {
  private $activeModal = inject(NgbActiveModal)
  private $api = inject(ApiService)
  private $toastr = inject(ToastrService)
  private $translate = inject(TranslateService)

  @Input() bridges: { username: string, name: string, type?: 'hap' | 'matter', identifier?: string }[] = []

  public async onRestartChildBridgeClick() {
    try {
      for (const bridge of this.bridges) {
        // Use the unified endpoint for both HAP and Matter bridges
        const identifier = bridge.identifier || bridge.username
        await firstValueFrom(this.$api.put(`/child-bridges/${identifier}/restart`, {}))
      }
      this.$toastr.success(
        this.$translate.instant('plugins.manage.child_bridge_restart'),
        this.$translate.instant('toast.title_success'),
      )
    } catch (error) {
      console.error(error)
      this.$toastr.error(this.$translate.instant('plugins.manage.child_bridge_restart_failed'), this.$translate.instant('toast.title_error'))
    } finally {
      this.$activeModal.close()
    }
  }

  public dismissModal() {
    this.$activeModal.dismiss('Dismiss')
  }
}
