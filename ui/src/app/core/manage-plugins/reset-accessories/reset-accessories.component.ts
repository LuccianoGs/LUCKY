import { NgClass } from '@angular/common'
import { Component, inject, Input, OnInit } from '@angular/core'
import { Router } from '@angular/router'
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap'
import { TranslatePipe, TranslateService } from '@ngx-translate/core'
import { ToastrService } from 'ngx-toastr'
import { firstValueFrom } from 'rxjs'

import { ApiService } from '@/app/core/api.service'
import { ChildBridge, MatterBridge, Plugin } from '@/app/core/manage-plugins/manage-plugins.interfaces'

@Component({
  templateUrl: './reset-accessories.component.html',
  standalone: true,
  imports: [
    NgClass,
    TranslatePipe,
  ],
})
export class ResetAccessoriesComponent implements OnInit {
  private $activeModal = inject(NgbActiveModal)
  private $api = inject(ApiService)
  private $router = inject(Router)
  private $toastr = inject(ToastrService)
  private $translate = inject(TranslateService)

  @Input() childBridges: ChildBridge[] = []
  @Input() matterBridges: MatterBridge[] = []
  @Input() plugin: Plugin
  @Input() fromBridgeConfig: boolean = false

  public clicked: boolean = false
  public pairings: any[] = []
  public matterPairings: any[] = []
  public toDelete: string[] = []
  public matterToDelete: string[] = []

  public ngOnInit(): void {
    this.loadPairings()
  }

  public toggleList(id: string, type: string = 'hap') {
    if (type === 'matter') {
      if (this.matterToDelete.includes(id)) {
        this.matterToDelete = this.matterToDelete.filter((item: string) => item !== id)
      } else {
        this.matterToDelete.push(id)
      }
    } else {
      if (this.toDelete.includes(id)) {
        this.toDelete = this.toDelete.filter((item: string) => item !== id)
      } else {
        this.toDelete.push(id)
      }
    }
  }

  public async cleanBridges() {
    this.clicked = true

    try {
      // Remove HAP bridge accessories
      if (this.toDelete.length > 0) {
        await firstValueFrom(this.$api.delete('/child-bridges/accessories', {
          body: this.toDelete.map((username: string) => ({
            username,
          })),
        }))
      }

      // Remove Matter bridge pairings
      if (this.matterToDelete.length > 0) {
        for (const identifier of this.matterToDelete) {
          await firstValueFrom(this.$api.delete(`/child-bridges/${identifier}/pairing`, {
            params: { resetPairingInfo: true },
          }))
        }
      }

      this.$toastr.success(this.$translate.instant('reset.accessory_ind.done'), this.$translate.instant('toast.title_success'))
      this.$activeModal.close()
      void this.$router.navigate(['/restart'], {
        queryParams: { restarting: true },
      })
    } catch (error) {
      this.clicked = false
      console.error(error)
      this.$toastr.error(this.$translate.instant('reset.accessory_ind.fail'), this.$translate.instant('toast.title_error'))
    }
  }

  public dismissModal() {
    this.$activeModal.dismiss('Dismiss')
  }

  private async loadPairings() {
    try {
      // Load HAP child bridges
      this.pairings = (await firstValueFrom(this.$api.get('/child-bridges', {
        params: { filter: 'hap' },
      })))
        .filter((bridge: any) => this.childBridges.find(childBridge => childBridge.username === bridge.username))
        .sort((a, b) => a.name.localeCompare(b.name))

      // Load Matter bridge pairings
      if (this.matterBridges && this.matterBridges.length > 0) {
        this.matterPairings = this.matterBridges
          .filter(bridge => bridge.commissioned === true)
          .map(bridge => ({
            id: bridge.identifier,
            name: bridge.name,
            type: 'matter',
          }))
          .sort((a, b) => a.name.localeCompare(b.name))
      }
    } catch (error) {
      console.error(error)
      this.$toastr.error(this.$translate.instant('settings.unpair_bridge.load_error'), this.$translate.instant('toast.title_error'))
      this.$activeModal.close()
    }
  }
}
