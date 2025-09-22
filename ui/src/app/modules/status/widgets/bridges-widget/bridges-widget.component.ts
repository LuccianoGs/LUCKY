import { NgClass } from '@angular/common'
import { Component, inject, Input, OnDestroy, OnInit } from '@angular/core'
import { NgbTooltip } from '@ng-bootstrap/ng-bootstrap'
import { TranslatePipe, TranslateService } from '@ngx-translate/core'
import { ToastrService } from 'ngx-toastr'
import { firstValueFrom } from 'rxjs'

import { ApiService } from '@/app/core/api.service'
import { AuthService } from '@/app/core/auth/auth.service'
import { IoNamespace, WsService } from '@/app/core/ws.service'
import { Widget } from '@/app/modules/status/widgets/widgets.interfaces'

@Component({
  templateUrl: './bridges-widget.component.html',
  styleUrls: ['./bridges-widget.component.scss'],
  standalone: true,
  imports: [
    NgClass,
    NgbTooltip,
    TranslatePipe,
  ],
})
export class BridgesWidgetComponent implements OnInit, OnDestroy {
  private $api = inject(ApiService)
  private $auth = inject(AuthService)
  private $toastr = inject(ToastrService)
  private $translate = inject(TranslateService)
  private $ws = inject(WsService)
  private ioMain: IoNamespace
  private ioBridges: IoNamespace

  @Input() widget: Widget

  public homebridgeStatus = {} as any
  public childBridges = [] // All bridge types
  public hapBridges = [] // HAP bridges only
  public matterBridges = [] // Matter bridges only
  public externalBridges = [] // External bridges only
  public isRestarting = false
  public isAdmin = this.$auth.user.admin

  public async ngOnInit(): Promise<void> {
    this.ioMain = this.$ws.getExistingNamespace('status')
    this.ioMain.socket.on('homebridge-status', (data) => {
      this.homebridgeStatus = data
      if (data.status === 'up') {
        this.isRestarting = false
      }
    })
    this.ioMain.connected.subscribe(async () => {
      await this.getHomebridgeStatus()
    })
    if (this.ioMain.socket.connected) {
      await this.getHomebridgeStatus()
    }
    this.ioMain.socket.on('disconnect', () => {
      this.homebridgeStatus.status = 'down'
    })

    // Connect to unified child-bridges namespace
    this.ioBridges = this.$ws.connectToNamespace('child-bridges')
    this.ioBridges.connected.subscribe(async () => {
      await this.getBridgeMetadata()
      this.ioBridges.socket.emit('monitor-bridge-status')
    })

    // Handle unified bridge status updates
    this.ioBridges.socket.on('bridge-status-update', (data: any) => {
      const identifier = data.identifier || data.username
      const existingBridge = this.childBridges.find(x =>
        (x.identifier === identifier) || (x.username === identifier),
      )

      if (existingBridge) {
        Object.assign(existingBridge, data)
        if (data.status === 'ok') {
          existingBridge.restarting = false
        }
      } else {
        this.childBridges.push(data)
        this.updateBridgeArrays()
      }
    })
  }

  public async restartBridge(bridge: any) {
    try {
      bridge.restarting = true
      // For HAP and External bridges, remove colons from MAC address for URL
      // For Matter bridges, use serialNumber as-is (e.g., HB-XXXXXXXX-XXXX)
      let usernameForUrl = bridge.username || bridge.identifier
      if ((bridge.type === 'hap' || bridge.type === 'external' || !bridge.type) && usernameForUrl && usernameForUrl.includes(':')) {
        usernameForUrl = usernameForUrl.replace(/:/g, '')
      }
      await firstValueFrom(this.$api.put(`/child-bridges/${usernameForUrl}/restart`, {}))
    } catch (error) {
      console.error(error)
      this.$toastr.error(this.$translate.instant('status.widget.bridge.restart_error'), this.$translate.instant('toast.title_error'))
    } finally {
      setTimeout(() => {
        bridge.restarting = false
      }, 15000)
    }
  }

  public restartHomebridge() {
    this.isRestarting = true
    this.$api.put('/server/restart', {}).subscribe({
      error: (error: any) => {
        console.error(error)
        this.$toastr.error(this.$translate.instant('restart.toast_server_restart_error'), this.$translate.instant('toast.title_error'))
      },
    })
    setTimeout(() => {
      this.isRestarting = false
    }, 15000)
  }

  public ngOnDestroy(): void {
    this.ioMain.end()
    this.ioBridges.end()
  }

  private async getHomebridgeStatus() {
    this.homebridgeStatus = await firstValueFrom(this.ioMain.request('get-homebridge-status'))
  }

  private async getBridgeMetadata() {
    try {
      // Use unified endpoint to get all bridge types
      const data = await firstValueFrom(this.ioBridges.request('get-bridge-status'))
      this.childBridges = data
      this.updateBridgeArrays()
    } catch (error) {
      console.error(error)
    }
  }

  private updateBridgeArrays() {
    // Sort all bridges
    this.childBridges.sort((a, b) => a.name.localeCompare(b.name))

    // Filter by type for separate arrays if needed by template
    this.hapBridges = this.childBridges.filter(b => b.type === 'hap' || !b.type)
    this.matterBridges = this.childBridges.filter(b => b.type === 'matter')
    this.externalBridges = this.childBridges.filter(b => b.type === 'external')
  }
}
