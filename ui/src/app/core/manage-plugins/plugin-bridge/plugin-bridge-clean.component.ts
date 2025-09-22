import type { DeviceInfo, PluginSchema } from '@/app/core/manage-plugins/manage-plugins.interfaces'

import { NgClass } from '@angular/common'
import { Component, inject, Input, OnDestroy, OnInit } from '@angular/core'
import { FormsModule } from '@angular/forms'
import { Router } from '@angular/router'
import { NgbActiveModal, NgbAlert, NgbModal } from '@ng-bootstrap/ng-bootstrap'
import { TranslatePipe, TranslateService } from '@ngx-translate/core'
import { ToastrService } from 'ngx-toastr'
import { firstValueFrom } from 'rxjs'

import { ApiService } from '@/app/core/api.service'
import { QrcodeComponent } from '@/app/core/components/qrcode/qrcode.component'
import { RestartHomebridgeComponent } from '@/app/core/components/restart-homebridge/restart-homebridge.component'
import { Plugin } from '@/app/core/manage-plugins/manage-plugins.interfaces'
import { ManagePluginsService } from '@/app/core/manage-plugins/manage-plugins.service'
import { ResetAccessoriesComponent } from '@/app/core/manage-plugins/reset-accessories/reset-accessories.component'
import { SettingsService } from '@/app/core/settings.service'
import { IoNamespace, WsService } from '@/app/core/ws.service'

@Component({
  templateUrl: './plugin-bridge.component.html',
  styleUrls: ['./plugin-bridge.component.scss'],
  standalone: true,
  imports: [
    FormsModule,
    NgbAlert,
    QrcodeComponent,
    NgClass,
    TranslatePipe,
  ],
})
export class PluginBridgeComponent implements OnInit, OnDestroy {
  private $activeModal = inject(NgbActiveModal)
  private $api = inject(ApiService)
  private $modal = inject(NgbModal)
  private $plugin = inject(ManagePluginsService)
  private $router = inject(Router)
  private $settings = inject(SettingsService)
  private $toastr = inject(ToastrService)
  private $translate = inject(TranslateService)
  private $ws = inject(WsService)

  // WebSocket connections
  private ioChild: IoNamespace
  private ioMatter: IoNamespace

  @Input() plugin: Plugin
  @Input() schema: PluginSchema
  @Input() justInstalled = false

  // UI State
  public loading = true
  public saveInProgress = false
  public isPlatform = false
  public selectedBlock: string = '0'

  // Configuration blocks and bridges
  public configBlocks: any[] = []
  public pluginConfig = []
  public enabledBlocks: boolean[] = []

  // HAP Bridge properties
  public hasHapConfig = false
  public enableHapBridge = false
  public childBridgeStatus: 'ok' | 'down' | 'pending' | 'unknown' = 'unknown'
  public childBridgeRestartInProgress = false
  public deviceInfo: Record<string, DeviceInfo> = {}

  // Matter Bridge properties
  public hasMatterConfig = false
  public enableMatterBridge = false
  public matterBridgeStatus: 'ok' | 'down' | 'pending' | 'unknown' = 'unknown'
  public matterBridgeRestartInProgress = false
  public matterBridgeInfo: Map<number, any> = new Map()

  // All bridges from child-bridges service
  public allBridges: any[] = []

  // Deletion tracking
  public deleteBridges: any[] = []
  public deleteMatterBridges: any[] = []
  public deletingPairedBridge = false
  public deletingCommissionedMatterBridge = false

  // Link management
  public bridgesAvailableForLink: any[] = []
  public currentlySelectedLink: any = null
  public currentBridgeHasLinks = false

  // Commissioning
  public commissioningInfo: Map<number, any> = new Map()
  public commissioningWindowOpen: Map<number, boolean> = new Map()
  public commissioningActionInProgress: Map<number, boolean> = new Map()
  public commissioningDuration = 10

  // Original state tracking
  private originalBridges: any[] = []
  private originalMatterBridges: any[] = []
  private bridgeCache: Map<number, any> = new Map()
  private matterBridgeCache: Map<number, any> = new Map()

  async ngOnInit() {
    this.loading = true

    try {
      // Get plugin type
      await this.getPluginType()

      // Connect to WebSocket namespaces
      this.ioChild = this.$ws.connectToNamespace('child-bridges')
      this.ioMatter = this.$ws.connectToNamespace('matter-bridges')

      // Set up real-time bridge monitoring
      this.setupBridgeMonitoring()

      // Load plugin configuration
      await this.loadPluginConfig()

      // Initial bridge status fetch
      await this.getBridgeStatus()

      // Select first block
      if (this.configBlocks.length > 0) {
        await this.selectBlock('0')
      }
    } catch (error) {
      console.error('Failed to initialize plugin bridge component:', error)
    } finally {
      this.loading = false
    }
  }

  ngOnDestroy() {
    if (this.ioChild) {
      this.ioChild.end()
    }
    if (this.ioMatter) {
      this.ioMatter.end()
    }
  }

  /**
   * Setup real-time bridge monitoring using child-bridges namespace
   */
  private setupBridgeMonitoring() {
    // When connected, request monitoring
    this.ioChild.connected.subscribe(() => {
      this.ioChild.socket.emit('monitor-bridge-status')
    })

    // Handle real-time bridge status updates
    this.ioChild.socket.on('bridge-status-update', (data: any) => {
      // Update our local bridge list
      const existingIndex = this.allBridges.findIndex(b =>
        (b.username === data.username)
        || (b.serialNumber === data.serialNumber)
        || (b.identifier === data.identifier),
      )

      if (existingIndex >= 0) {
        this.allBridges[existingIndex] = data
      } else {
        this.allBridges.push(data)
      }

      // Update status for current view
      this.updateCurrentBridgeStatus()
    })
  }

  /**
   * Get initial bridge status from child-bridges service
   */
  private async getBridgeStatus() {
    try {
      if (this.ioChild?.socket?.connected) {
        this.allBridges = await firstValueFrom(this.ioChild.request('get-bridge-status'))
        this.updateCurrentBridgeStatus()
      }
    } catch (error) {
      console.error('Failed to get bridge status:', error)
    }
  }

  /**
   * Update the status for currently displayed bridges
   */
  private updateCurrentBridgeStatus() {
    const currentBlock = this.configBlocks[Number(this.selectedBlock)]
    if (!currentBlock)
      return

    // Update HAP bridge status
    if (currentBlock._bridge?.username) {
      const hapBridge = this.allBridges.find(b =>
        b.type === 'hap' && b.username === currentBlock._bridge.username,
      )
      this.childBridgeStatus = hapBridge?.status || 'unknown'
    }

    // Update Matter bridge status
    if (currentBlock._matter) {
      const matterBridge = this.allBridges.find(b =>
        b.type === 'matter' && b.plugin === this.plugin.name,
      )
      if (matterBridge) {
        this.matterBridgeStatus = matterBridge.status || 'unknown'

        // Update matterBridgeInfo for current block
        const currentInfo = this.matterBridgeInfo.get(Number(this.selectedBlock)) || {}
        this.matterBridgeInfo.set(Number(this.selectedBlock), {
          ...currentInfo,
          status: matterBridge.status || 'unknown',
          serialNumber: matterBridge.serialNumber || matterBridge.username,
        })
      }
    }
  }

  /**
   * Get plugin type from API
   */
  private async getPluginType() {
    try {
      const alias = await firstValueFrom(this.$api.get(`/plugins/alias/${encodeURIComponent(this.plugin.name)}`))
      this.isPlatform = alias.pluginType === 'platform'
    } catch (error) {
      console.error('Failed to get plugin type:', error)
      this.isPlatform = true
    }
  }

  /**
   * Load plugin configuration
   */
  private async loadPluginConfig() {
    try {
      this.configBlocks = await firstValueFrom(this.$api.get(`/config-editor/plugin/${encodeURIComponent(this.plugin.name)}`))

      for (const [i, block] of this.configBlocks.entries()) {
        // Process HAP bridges
        if (block._bridge?.username) {
          this.hasHapConfig = true
          this.enabledBlocks[i] = true
          this.bridgeCache.set(i, block._bridge)
          await this.getDeviceInfo(block._bridge.username)
          this.originalBridges.push(block._bridge)
        }

        // Process Matter bridges
        if (block._matter) {
          this.hasMatterConfig = true
          this.enabledBlocks[i] = true
          this.matterBridgeCache.set(i, block._matter)
          await this.getMatterBridgeInfo(i)
          this.originalMatterBridges.push({
            ...block._matter,
            blockIndex: i,
            blockName: block.name || block.platform || block.accessory,
          })
        }
      }

      // Enable all blocks if just installed
      if (this.justInstalled && this.bridgeCache.size === 0 && this.matterBridgeCache.size === 0) {
        this.configBlocks.forEach((block, index) => {
          this.enabledBlocks[index] = true
        })
      }
    } catch (error) {
      console.error('Failed to load plugin config:', error)
    }
  }

  /**
   * Get HAP device info
   */
  private async getDeviceInfo(username: string) {
    try {
      const usernameForUrl = username.replace(/:/g, '')
      this.deviceInfo[username] = await firstValueFrom(this.$api.get(`/child-bridges/${usernameForUrl}/pairings`))
    } catch (error) {
      console.error(`Failed to get device info for ${username}:`, error)
    }
  }

  /**
   * Get Matter bridge info
   */
  private async getMatterBridgeInfo(index: number) {
    try {
      const matterBridges: any[] = await firstValueFrom(this.ioMatter.request('get-matter-bridges-status'))
      const bridge = matterBridges.find(b => b.plugin === this.plugin.name)

      if (bridge) {
        // Get current status from allBridges
        const statusBridge = this.allBridges.find(b =>
          b.type === 'matter'
          && (b.serialNumber === bridge.serialNumber || b.username === bridge.serialNumber),
        )

        this.matterBridgeInfo.set(index, {
          qrCode: bridge.qrCode,
          manualPairingCode: bridge.manualPairingCode,
          serialNumber: bridge.serialNumber,
          commissioned: !!bridge.commissioned,
          status: statusBridge?.status || 'unknown',
        })
      }
    } catch (error) {
      console.error('Failed to get Matter bridge info:', error)
    }
  }

  /**
   * Select a configuration block
   */
  public async selectBlock(index: string) {
    this.selectedBlock = index
    const block = this.configBlocks[Number(index)]

    if (!block)
      return

    // Update HAP bridge status
    this.enableHapBridge = !!block._bridge
    if (block._bridge?.username) {
      await this.getDeviceInfo(block._bridge.username)
    }

    // Update Matter bridge status
    this.enableMatterBridge = !!block._matter
    if (block._matter) {
      await this.getMatterBridgeInfo(Number(index))
    }

    // Update current bridge status
    this.updateCurrentBridgeStatus()
  }

  /**
   * Toggle HAP bridge
   */
  public async toggleHapBridge(enable: boolean) {
    const index = Number(this.selectedBlock)
    const block = this.configBlocks[index]
    this.enableHapBridge = enable
    this.enabledBlocks[index] = enable || this.enableMatterBridge

    if (enable) {
      const cached = this.bridgeCache.get(index)
      block._bridge = cached || {
        username: this.generateUsername(),
        port: await this.getRandomPort(),
      }
      this.hasHapConfig = true
      await this.getDeviceInfo(block._bridge.username)
    } else {
      if (block._bridge) {
        this.bridgeCache.set(index, { ...block._bridge })
      }
      delete block._bridge
      this.hasHapConfig = this.configBlocks.some(b => b._bridge)
    }
  }

  /**
   * Toggle Matter bridge
   */
  public async toggleMatterBridge(enable: boolean) {
    const index = Number(this.selectedBlock)
    const block = this.configBlocks[index]
    this.enableMatterBridge = enable
    this.enabledBlocks[index] = enable || this.enableHapBridge

    if (enable) {
      const cached = this.matterBridgeCache.get(index)
      block._matter = cached || {
        name: undefined,
        port: undefined,
        debug: undefined,
      }
      this.hasMatterConfig = true
      await this.getMatterBridgeInfo(index)
    } else {
      if (block._matter) {
        this.matterBridgeCache.set(index, { ...block._matter })
      }
      delete block._matter
      this.hasMatterConfig = this.configBlocks.some(b => b._matter)
    }
  }

  /**
   * HAP Bridge actions
   */
  public async doChildBridgeAction(action: 'start' | 'stop' | 'restart') {
    this.childBridgeRestartInProgress = true
    try {
      const block = this.configBlocks[Number(this.selectedBlock)]
      if (block?._bridge?.username) {
        await firstValueFrom(this.ioChild.request(`${action}-child-bridge`, block._bridge.username))

        // Update local status immediately
        if (action === 'stop')
          this.childBridgeStatus = 'down'
        else if (action === 'start')
          this.childBridgeStatus = 'pending'
        else if (action === 'restart')
          this.childBridgeStatus = 'pending'
      }
    } catch (error) {
      console.error(`Failed to ${action} HAP bridge:`, error)
      this.$toastr.error(
        this.$translate.instant('plugins.bridge.action_error', { action }),
        this.$translate.instant('toast.title_error'),
      )
    } finally {
      setTimeout(() => {
        this.childBridgeRestartInProgress = false
      }, action === 'restart' ? 12000 : 4000)
    }
  }

  /**
   * Matter Bridge actions
   */
  public async doMatterBridgeAction(action: 'start' | 'stop' | 'restart') {
    this.matterBridgeRestartInProgress = true
    try {
      const matterInfo = this.matterBridgeInfo.get(Number(this.selectedBlock))
      if (matterInfo?.serialNumber) {
        await firstValueFrom(this.ioMatter.request(`${action}-matter-bridge`, matterInfo.serialNumber))

        // Update local status immediately
        let newStatus = 'unknown'
        if (action === 'stop')
          newStatus = 'down'
        else if (action === 'start')
          newStatus = 'pending'
        else if (action === 'restart')
          newStatus = 'pending'

        this.matterBridgeStatus = newStatus
        this.matterBridgeInfo.set(Number(this.selectedBlock), {
          ...matterInfo,
          status: newStatus,
        })
      }
    } catch (error) {
      console.error(`Failed to ${action} Matter bridge:`, error)
      this.$toastr.error(
        this.$translate.instant('plugins.bridge.action_error', { action }),
        this.$translate.instant('toast.title_error'),
      )
    } finally {
      setTimeout(() => {
        this.matterBridgeRestartInProgress = false
      }, action === 'restart' ? 12000 : 4000)
    }
  }

  /**
   * Save configuration
   */
  public async save() {
    this.saveInProgress = true
    try {
      // Filter out empty blocks
      const config = this.configBlocks.filter(block =>
        this.enabledBlocks[this.configBlocks.indexOf(block)],
      )

      await firstValueFrom(
        this.$api.post(`/config-editor/plugin/${encodeURIComponent(this.plugin.name)}`, config),
      )

      this.$activeModal.close(this.hasMatterConfig || this.hasHapConfig ? 'restart' : null)
    } catch (error) {
      console.error('Failed to save config:', error)
      this.$toastr.error(
        this.$translate.instant('config.toast_failed_to_save_config'),
        this.$translate.instant('toast.title_error'),
      )
    } finally {
      this.saveInProgress = false
    }
  }

  /**
   * Reset bridges
   */
  public async resetBridges() {
    const ref = this.$modal.open(ResetAccessoriesComponent, {
      size: 'lg',
    })
    ref.componentInstance.bridges = [
      ...this.deleteBridges,
      ...this.deleteMatterBridges,
    ]
  }

  /**
   * Format Matter pairing code
   */
  public formatMatterPairingCode(code: string | undefined): string {
    if (!code || code.length !== 11) {
      return code || ''
    }
    return `${code.slice(0, 4)}-${code.slice(4, 7)}-${code.slice(7)}`
  }

  /**
   * Open commissioning window
   */
  public async openCommissioningWindow(index: number) {
    this.commissioningActionInProgress.set(index, true)
    try {
      const matterInfo = this.matterBridgeInfo.get(index)
      if (matterInfo?.serialNumber) {
        const result = await firstValueFrom(
          this.$api.post('/matter-bridges/commissioning-window/open', {
            bridgeId: matterInfo.serialNumber,
            duration: this.commissioningDuration,
          }),
        )
        this.commissioningInfo.set(index, result)
        this.commissioningWindowOpen.set(index, true)
      }
    } catch (error) {
      console.error('Failed to open commissioning window:', error)
      this.$toastr.error(
        this.$translate.instant('matter.commissioning_error'),
        this.$translate.instant('toast.title_error'),
      )
    } finally {
      this.commissioningActionInProgress.set(index, false)
    }
  }

  /**
   * Close commissioning window
   */
  public async closeCommissioningWindow(index: number) {
    this.commissioningActionInProgress.set(index, true)
    try {
      const matterInfo = this.matterBridgeInfo.get(index)
      if (matterInfo?.serialNumber) {
        await firstValueFrom(
          this.$api.post('/matter-bridges/commissioning-window/close', {
            bridgeId: matterInfo.serialNumber,
          }),
        )
        this.commissioningWindowOpen.set(index, false)
        this.commissioningInfo.delete(index)
      }
    } catch (error) {
      console.error('Failed to close commissioning window:', error)
    } finally {
      this.commissioningActionInProgress.set(index, false)
    }
  }

  /**
   * Get commissioning time remaining
   */
  public getCommissioningTimeRemaining(index: number): string {
    const info = this.commissioningInfo.get(index)
    if (!info?.expiresAt)
      return ''

    const now = Date.now()
    const expires = new Date(info.expiresAt).getTime()
    const remaining = Math.max(0, expires - now)

    const minutes = Math.floor(remaining / 60000)
    const seconds = Math.floor((remaining % 60000) / 1000)

    return `${minutes}:${seconds.toString().padStart(2, '0')}`
  }

  /**
   * Generate random username
   */
  private generateUsername(): string {
    const hexChars = '0123456789ABCDEF'
    let username = ''
    for (let i = 0; i < 6; i++) {
      if (i > 0)
        username += ':'
      username += hexChars.charAt(Math.floor(Math.random() * 16))
      username += hexChars.charAt(Math.floor(Math.random() * 16))
    }
    return username
  }

  /**
   * Get random available port
   */
  private async getRandomPort(): Promise<number> {
    try {
      const ports = await firstValueFrom(this.$api.get('/server/port/new'))
      return ports[0]
    } catch {
      return Math.floor(Math.random() * (60000 - 30000 + 1) + 30000)
    }
  }

  /**
   * Close modal
   */
  public close() {
    this.$activeModal.close()
  }

  /**
   * Restart Homebridge
   */
  public async restartHomebridge() {
    const ref = this.$modal.open(RestartHomebridgeComponent, {
      size: 'lg',
      backdrop: 'static',
    })

    const result = await ref.result
    if (result) {
      this.$activeModal.close()
    }
  }
}
