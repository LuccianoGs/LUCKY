import { NgClass, TitleCasePipe } from '@angular/common'
import { Component, inject, OnInit } from '@angular/core'
import { Router } from '@angular/router'
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap'
import { TranslatePipe, TranslateService } from '@ngx-translate/core'
import { ToastrService } from 'ngx-toastr'
import { firstValueFrom } from 'rxjs'

import { ApiService } from '@/app/core/api.service'

@Component({
  templateUrl: './reset-individual-bridges.component.html',
  standalone: true,
  imports: [
    NgClass,
    TitleCasePipe,
    TranslatePipe,
  ],
})
export class ResetIndividualBridgesComponent implements OnInit {
  private $activeModal = inject(NgbActiveModal)
  private $api = inject(ApiService)
  private $router = inject(Router)
  private $toastr = inject(ToastrService)
  private $translate = inject(TranslateService)

  public clicked: boolean = false
  public pairingsNonChild: any[] = []
  public pairingsChildActive: any[] = []
  public pairingsChildStale: any[] = []
  public toDelete: { id: string, resetPairingInfo: boolean }[] = []

  public ngOnInit(): void {
    this.loadPairings()
  }

  public toggleList(id: string, resetPairingInfo: boolean = false) {
    if (this.toDelete.some((item: { id: string }) => item.id === id)) {
      this.toDelete = this.toDelete.filter((item: { id: string, resetPairingInfo: boolean }) => item.id !== id)
    } else {
      this.toDelete.push({ id, resetPairingInfo })
    }
  }

  public isInList(id: string) {
    return this.toDelete.some((item: { id: string }) => item.id === id)
  }

  public removeBridges() {
    this.clicked = true
    return this.$api.delete('/child-bridges', {
      body: this.toDelete.map(bridge => ({ username: bridge.id, resetPairingInfo: bridge.resetPairingInfo })),
    }).subscribe({
      next: () => {
        this.$toastr.success(this.$translate.instant('reset.bridge_ind.done'), this.$translate.instant('toast.title_success'))
        this.$activeModal.close()
        void this.$router.navigate(['/restart'], {
          queryParams: { restarting: true },
        })
      },
      error: (error) => {
        this.clicked = false
        console.error(error)
        this.$toastr.error(this.$translate.instant('reset.bridge_ind.fail'), this.$translate.instant('toast.title_error'))
      },
    })
  }

  public dismissModal() {
    this.$activeModal.dismiss('Dismiss')
  }

  private async loadPairings() {
    try {
      const bridges = (await firstValueFrom(this.$api.get('/child-bridges')))
        .map((bridge: any) => ({
          ...bridge,
          // For HAP/external bridges, remove colons from MAC address; for Matter bridges, use serialNumber as-is
          _id: (bridge.type === 'hap' || bridge.type === 'external') ? bridge.username?.replace(/:/g, '') : bridge.username,
          _username: bridge.username,
          _isPaired: bridge.paired || bridge.commissioned || false,
          _category: bridge.type === 'external' ? bridge.category : 'bridge',
          _main: false, // Child bridges are never the main bridge
        }))
        .sort((a, b) => a.name.localeCompare(b.name))

      // Include Matter bridges with HAP bridges in the active list
      this.pairingsChildActive = bridges.filter((bridge: any) =>
        (bridge.type === 'hap' || bridge.type === 'matter') && bridge.status !== 'down')
      this.pairingsNonChild = bridges.filter((bridge: any) => bridge.type === 'external')
      this.pairingsChildStale = bridges.filter((bridge: any) =>
        (bridge.type === 'hap' || bridge.type === 'matter') && bridge.status === 'down')
    } catch (error) {
      console.error(error)
      this.$toastr.error(this.$translate.instant('settings.unpair_bridge.load_error'), this.$translate.instant('toast.title_error'))
      this.$activeModal.close()
    }
  }
}
