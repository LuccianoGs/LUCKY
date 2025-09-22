import { NgClass } from '@angular/common'
import { Component, inject, OnInit } from '@angular/core'
import { Router } from '@angular/router'
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap'
import { TranslatePipe, TranslateService } from '@ngx-translate/core'
import { ToastrService } from 'ngx-toastr'
import { firstValueFrom } from 'rxjs'

import { ApiService } from '@/app/core/api.service'

@Component({
  templateUrl: './remove-bridge-accessories.component.html',
  standalone: true,
  imports: [
    NgClass,
    TranslatePipe,
  ],
})
export class RemoveBridgeAccessoriesComponent implements OnInit {
  private $activeModal = inject(NgbActiveModal)
  private $api = inject(ApiService)
  private $router = inject(Router)
  private $toastr = inject(ToastrService)
  private $translate = inject(TranslateService)

  public clicked: boolean = false
  public pairings: any[] = []
  public toDelete: string[] = []

  public ngOnInit(): void {
    this.loadPairings()
  }

  public cleanBridges() {
    this.clicked = true
    return this.$api.delete('/child-bridges/accessories', {
      body: this.toDelete.map((username: string) => ({
        username,
      })),
    }).subscribe({
      next: () => {
        this.$toastr.success(this.$translate.instant('reset.accessory_ind.done'), this.$translate.instant('toast.title_success'))
        this.$activeModal.close()
        void this.$router.navigate(['/restart'], {
          queryParams: { restarting: true },
        })
      },
      error: (error) => {
        this.clicked = false
        console.error(error)
        this.$toastr.error(this.$translate.instant('reset.accessory_ind.fail'), this.$translate.instant('toast.title_error'))
      },
    })
  }

  public toggleList(id: string) {
    if (this.toDelete.includes(id)) {
      this.toDelete = this.toDelete.filter((item: string) => item !== id)
    } else {
      this.toDelete.push(id)
    }
  }

  public dismissModal() {
    this.$activeModal.dismiss('Dismiss')
  }

  private async loadPairings() {
    try {
      // Get both HAP and Matter bridges (excluding external)
      this.pairings = (await firstValueFrom(this.$api.get('/child-bridges')))
        .filter((bridge: any) => bridge.type === 'hap' || bridge.type === 'matter')
        .map((bridge: any) => ({
          ...bridge,
          // For HAP bridges, remove colons from MAC address; for Matter bridges, use serialNumber as-is
          _id: bridge.type === 'hap' ? bridge.username?.replace(/:/g, '') : bridge.username,
          _username: bridge.username,
          _isPaired: bridge.type === 'hap' ? (bridge.paired || false) : (bridge.commissioned || false),
          _category: 'bridge',
        }))
        .sort((a, b) => a.name.localeCompare(b.name))
    } catch (error) {
      console.error(error)
      this.$toastr.error(this.$translate.instant('settings.unpair_bridge.load_error'), this.$translate.instant('toast.title_error'))
      this.$activeModal.close()
    }
  }
}
