import type { DeviceInfo, PluginSchema } from '@/app/core/manage-plugins/manage-plugins.interfaces'

import { NgClass } from '@angular/common'
import { ChangeDetectorRef, Component, inject, Input, OnDestroy, OnInit } from '@angular/core'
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
  private $cdr = inject(ChangeDetectorRef)
  private ioMatter: IoNamespace

  @Input() plugin: Plugin
  @Input() schema: PluginSchema
  @Input() justInstalled = false

  public loading = true
  public canConfigure = true
  public configBlocks: any[] = []
  public selectedBlock: string = '0'
  public isPlatform: boolean
  public enabledBlocks: Record<number, boolean> = {}
  public bridgeCache: Map<number, Record<string, any>> = new Map()
  public matterBridgeCache: Map<number, Record<string, any>> = new Map()
  public originalBridges: any[] = []
  public originalMatterBridges: any[] = []
  public deviceInfo: Map<string, DeviceInfo | false> = new Map()
  public matterBridgeInfo: Map<number, any> = new Map()
  public saveInProgress = false
  public canShowBridgeDebug = false
  public deleteBridges: { id: string, bridgeName: string, paired: boolean, type?: 'hap' | 'matter' }[] = []
  public deleteMatterBridges: { identifier: string, name: string, commissioned?: boolean, passcode?: string }[] = []
  public deletingPairedBridge: boolean = false
  public deletingCommissionedMatterBridge: boolean = false
  public accessoryBridgeLinks: { index: string, usesIndex: string, name: string, username: string, port: number }[] = []
  public bridgesAvailableForLink: { index: string, usesIndex: string, name: string, username: string, port: number }[] = []
  public currentlySelectedLink: { index: string, usesIndex: string, name: string, username: string, port: number } | null = null
  public currentBridgeHasLinks: boolean = false
  public hasHapConfig = false
  public hasMatterConfig = false
  public enableHapBridge = false
  public enableMatterBridge = false
  public childBridgeStatus: 'ok' | 'down' | 'pending' | 'unknown' = 'unknown'
  public matterBridgeStatus: 'ok' | 'down' | 'pending' | 'unknown' = 'unknown'
  public childBridgeRestartInProgress = false
  public matterBridgeRestartInProgress = false
  public allChildBridgesStopped: boolean | null = null // null means unknown
  public allMatterBridgesStopped: boolean | null = null // null means unknown
  public setChildBridges: any[] = []
  public setMatterBridges: any[] = []
  private ioChild: IoNamespace
  public readonly linkChildBridges = '<a href="https://github.com/homebridge/homebridge/wiki/Child-Bridges" target="_blank"><i class="fas fa-external-link-alt primary-text"></i></a>'
  public readonly linkDebug = '<a href="https://github.com/homebridge/homebridge-config-ui-x/wiki/Debug-Common-Values" target="_blank"><i class="fa fa-external-link-alt primary-text"></i></a>'

  // Commissioning window properties
  public commissioningWindowOpen: Map<number, boolean> = new Map()
  public commissioningInfo: Map<number, any> = new Map()
  public commissioningActionInProgress: Map<number, boolean> = new Map()
  public commissioningDuration = 5 // Default 5 minutes
  public commissioningTimers: Map<number, any> = new Map()

  public async ngOnInit(): Promise<void> {
    // Connect to WebSockets but don't wait for them
    this.ioMatter = this.$ws.connectToNamespace('matter-bridges')
    this.ioChild = this.$ws.connectToNamespace('child-bridges')

    // Set up unified real-time monitoring for all bridges
    this.ioChild.connected.subscribe(() => {
      this.ioChild.socket.emit('monitor-bridge-status')
    })

    this.ioChild.socket.on('bridge-status-update', (data: any) => {
      // Handle HAP bridge updates
      if (data.type === 'hap' && this.hasHapConfig) {
        const existingBridge = this.setChildBridges.find(x => x.username === data.username)
        if (existingBridge) {
          Object.assign(existingBridge, data)
        } else {
          // Check if this bridge belongs to us
          const configuredUsernames = this.configBlocks
            .filter(b => b._bridge?.username)
            .map(b => b._bridge.username)
          if (configuredUsernames.includes(data.username)) {
            this.setChildBridges.push(data)
          }
        }
        this.updateChildBridgeStatus()
      }

      // Handle Matter bridge updates
      if (data.type === 'matter' && this.hasMatterConfig) {
        // First try to find by serialNumber/username
        let existingBridge = this.setMatterBridges.find(x => x.serialNumber === data.serialNumber || x.username === data.username)

        // If not found and this is our plugin, check if this is a serialNumber change (after restart)
        if (!existingBridge && data.plugin === this.plugin.name) {
          existingBridge = this.setMatterBridges.find(x => x.plugin === this.plugin.name)
        }

        if (existingBridge) {
          Object.assign(existingBridge, data)
        } else {
          // Check if this bridge belongs to us
          if (data.plugin === this.plugin.name) {
            this.setMatterBridges.push(data)
          }
        }

        // Update matterBridgeInfo with the new status for all blocks
        let updatedCurrentBlock = false
        for (const [index, info] of this.matterBridgeInfo.entries()) {
          // First try exact match by serialNumber
          let shouldUpdate = info && (info.serialNumber === data.serialNumber || info.serialNumber === data.username)

          // If no match and this is our plugin, update any Matter bridge info for this plugin
          if (!shouldUpdate && data.plugin === this.plugin.name && this.configBlocks[index]?._matter) {
            shouldUpdate = true
            // Update the serialNumber in matterBridgeInfo if it changed
            // SerialNumber may have changed if bridge was restarted
          }

          if (shouldUpdate) {
            const updatedInfo = {
              ...info,
              serialNumber: data.serialNumber, // Update serialNumber in case it changed
              status: data.status || 'unknown',
            }
            this.matterBridgeInfo.set(index, updatedInfo)

            // Check if this is the currently selected block
            if (index === Number(this.selectedBlock)) {
              updatedCurrentBlock = true
            }
          }
        }

        // Update the overall Matter bridge status
        this.updateMatterBridgeStatus()

        // Always trigger change detection for Matter updates
        this.$cdr.detectChanges()

        // If we updated the current block, also update the selected bridge status
        if (updatedCurrentBlock) {
          this.updateSelectedMatterBridgeStatus()
          // Extra change detection trigger
          setTimeout(() => this.$cdr.detectChanges(), 100)
        }
      }
    })

    // Keep the Matter bridge info update logic
    this.ioMatter.socket.on('matter-bridge-status-update', (data: any) => {
      // If this update includes a username and we're displaying this bridge, update the info
      if (data.serialNumber && this.selectedBlock !== undefined) {
        const selectedConfig = this.configBlocks[Number(this.selectedBlock)]
        if (selectedConfig?._matter && data.plugin === this.plugin.name) {
          // Update the matterBridgeInfo with the new data
          const currentInfo = this.matterBridgeInfo.get(Number(this.selectedBlock))
          if (currentInfo) {
            this.matterBridgeInfo.set(Number(this.selectedBlock), {
              ...currentInfo,
              serialNumber: data.serialNumber,
              qrCode: data.qrCode || currentInfo.qrCode,
              manualPairingCode: data.manualPairingCode || currentInfo.manualPairingCode,
              commissioned: typeof data.commissioned === 'boolean' ? data.commissioned : currentInfo.commissioned,
            })
          }
        }
      }
    })

    // Wait for the critical operations
    await Promise.all([this.getPluginType(), this.loadPluginConfig()])
    // Try to refresh bridge status but don't let it block the modal
    this.refreshBridgeStatus().catch((err) => {
      console.error('Failed to refresh bridge status:', err)
    })
    this.canShowBridgeDebug = this.$settings.env.homebridgeVersion.startsWith('2')
    this.loading = false
  }

  public async onBlockChange(index: string) {
    this.selectedBlock = index
    this.currentlySelectedLink = this.accessoryBridgeLinks.find(link => link.index === index) || null
    this.currentBridgeHasLinks = this.accessoryBridgeLinks.some(link => link.usesIndex === index)
    this.bridgesAvailableForLink = []

    // Fetch Matter bridge info for the selected block if Matter is configured
    if (this.configBlocks[Number(index)]._matter) {
      // First refresh the bridge status to get latest status from unified service
      await this.refreshBridgeStatus()
      // Then get Matter bridge info which will now include the status
      await this.getMatterBridgeInfo(Number(index))
      // Update the status for the selected Matter bridge
      this.updateSelectedMatterBridgeStatus()
    }

    // Update HAP bridge status for the selected block
    if (this.configBlocks[Number(index)]._bridge) {
      const bridge = this.setChildBridges.find(b => b.username === this.configBlocks[Number(index)]._bridge?.username)
      if (bridge) {
        this.childBridgeStatus = bridge.status || 'unknown'
      }
    }

    // Bridges available for link can only be accessory blocks
    if (this.configBlocks[Number(index)].accessory) {
      for (const [i, bridge] of Array.from(this.bridgeCache.entries())) {
        if (!this.deleteBridges.some(b => b.id === bridge.username)) {
          if (i < Number(index)) {
            this.bridgesAvailableForLink.push({
              index: i.toString(),
              usesIndex: index,
              name: bridge.name,
              port: bridge.port,
              username: bridge.username,
            })
          }
        }
      }
    }
  }

  public onLinkBridgeChange(username: string) {
    if (username) {
      // Get the index of the first block in the config with this bridge username
      const index = this.configBlocks.findIndex(block => block._bridge?.username === username)

      // Update the accessoryBridgeLinks
      this.accessoryBridgeLinks.push({
        index: this.selectedBlock,
        usesIndex: index.toString(),
        name: this.bridgeCache.get(index)?.name,
        port: this.bridgeCache.get(index)?.port,
        username,
      })

      // Update currently selected link
      this.currentlySelectedLink = this.accessoryBridgeLinks.find(link => link.index === this.selectedBlock) || null
      this.enabledBlocks[Number(this.selectedBlock)] = true

      // Update this block with the bridge details
      const block = this.configBlocks[Number(this.selectedBlock)]
      block._bridge = {
        username,
      }
    }
  }

  private async getPluginType() {
    try {
      const alias = await firstValueFrom(this.$api.get(`/plugins/alias/${encodeURIComponent(this.plugin.name)}`))
      this.isPlatform = alias.pluginType === 'platform'
    } catch (error) {
      console.error('Failed to get plugin type:', error)
      // Don't close the modal, just default to platform
      this.isPlatform = true
    }
  }

  private async loadPluginConfig() {
    try {
      this.configBlocks = await firstValueFrom(this.$api.get(`/config-editor/plugin/${encodeURIComponent(this.plugin.name)}`))

      // First refresh bridge status to populate setMatterBridges
      await this.refreshBridgeStatus()

      for (const [i, block] of this.configBlocks.entries()) {
        // Check for HAP bridges
        if (block._bridge && block._bridge.username) {
          this.hasHapConfig = true
          this.enabledBlocks[i] = true

          // For accessory plugin blocks, the username might be the same as a previous block
          const existingBridgeIndex = Array.from(this.bridgeCache.values()).findIndex(bridge => bridge.username === block._bridge.username)
          const existingBridge = existingBridgeIndex !== -1 ? Array.from(this.bridgeCache.values())[existingBridgeIndex] : undefined
          if (existingBridge) {
            block._bridge.env = {}
            this.accessoryBridgeLinks.push({
              index: i.toString(),
              usesIndex: existingBridgeIndex.toString(),
              name: existingBridge.name,
              port: existingBridge.port,
              username: block._bridge.username,
            })
          } else {
            block._bridge.env = block._bridge.env || {}
            this.bridgeCache.set(i, block._bridge)
            await this.getDeviceInfo(block._bridge.username)

            // If the bridge does not have a name in the config, then override it from the pairing
            if (!block._bridge.name) {
              block._bridge.name = this.deviceInfo[block._bridge.username]?.displayName
            }
            this.originalBridges.push(block._bridge)

            // Update status after getting device info
            this.updateChildBridgeStatus()
          }
        }

        // Check for Matter bridges
        if (block._matter) {
          this.hasMatterConfig = true
          this.enabledBlocks[i] = true
          this.matterBridgeCache.set(i, block._matter)
          // Store the Matter bridge with block index for tracking
          this.originalMatterBridges.push({
            ...block._matter,
            blockIndex: i,
            blockName: block.name || block.platform || block.accessory,
          })
          // Get Matter bridge info after we have status data
          await this.getMatterBridgeInfo(i)

          // Update status after getting Matter bridge info
          this.updateMatterBridgeStatus()
        }
      }

      // If the plugin has just been installed, and there are no existing bridges, enable all blocks
      if (this.justInstalled && this.bridgeCache.size === 0 && this.matterBridgeCache.size === 0) {
        this.configBlocks.forEach((block, index) => {
          this.enabledBlocks[index] = true
          this.toggleExternalBridge(block, true, index.toString())
        })
      }

      // Set initial enabled state based on what's configured
      this.enableHapBridge = this.hasHapConfig
      this.enableMatterBridge = this.hasMatterConfig

      // Check if the currently selected bridge has any links
      const currentBridgeLinks = this.accessoryBridgeLinks.find(link => link.username === this.bridgeCache.get(Number(this.selectedBlock))?.username)
      if (currentBridgeLinks) {
        this.currentBridgeHasLinks = true
      }
    } catch (error) {
      this.canConfigure = false
      console.error(error)
    }
  }

  public async toggleExternalBridge(block: any, enable: boolean, index: string) {
    // This method is kept for compatibility when toggling from other places
    // It now checks what type of bridge config exists and toggles appropriately
    if (enable) {
      // Determine what to enable based on existing config
      if (block._matter || (!block._bridge && !block._matter)) {
        // Prefer HAP if not already configured
        if (!block._bridge) {
          await this.toggleHapBridge(true)
        }
      }
      if (block._bridge) {
        // Keep existing HAP bridge
        const bridgeCache = this.bridgeCache.get(Number(index))
        block._bridge = {
          username: bridgeCache ? bridgeCache.username : this.generateUsername(),
          port: await this.getUnusedPort(),
          name: bridgeCache?.name,
          model: bridgeCache?.model,
          manufacturer: bridgeCache?.manufacturer,
          firmwareRevision: bridgeCache?.firmwareRevision,
          debugModeEnabled: bridgeCache?.debugModeEnabled,
          env: bridgeCache?.env,
        }

        if (this.deleteBridges.some(b => b.id === block._bridge.username)) {
          this.deleteBridges = this.deleteBridges.filter(b => b.id !== block._bridge.username)
        }

        this.bridgeCache.set(Number(index), block._bridge)
        this.hasHapConfig = true
        await this.getDeviceInfo(block._bridge.username)
      }
    } else {
      // Check for linked bridges
      if (this.accessoryBridgeLinks.some(link => link.index === index)) {
        this.accessoryBridgeLinks = this.accessoryBridgeLinks.filter(link => link.index !== index)
        this.currentlySelectedLink = null
      } else {
        // Handle bridge deletion
        if (block._matter) {
          await this.toggleMatterBridge(false)
        }
        if (block._bridge) {
          // Handle HAP bridge deletion
          // Store unused child bridge id for deletion, so no bridges are orphaned
          const originalBridge = this.originalBridges.find(b => b.username === block._bridge.username)
          if (originalBridge) {
            this.deleteBridges.push({
              id: block._bridge.username,
              bridgeName: block._bridge.name || originalBridge.displayName,
              paired: this.deviceInfo[block._bridge.username]?._isPaired,
              type: 'hap',
            })
          }
          delete block._bridge
          // Check if there are any HAP bridges left
          this.hasHapConfig = this.configBlocks.some(b => b._bridge?.username)
        }
      }
    }

    // Track Matter bridges that will be deleted
    this.deleteMatterBridges = []
    for (const originalMatter of this.originalMatterBridges) {
      // Check if this Matter bridge still exists in its original block
      const blockIndex = originalMatter.blockIndex
      const stillExists = this.configBlocks[blockIndex] && this.configBlocks[blockIndex]._matter

      if (!stillExists) {
        const matterInfo = this.matterBridgeInfo.get(blockIndex)
        const identifier = originalMatter.blockName || `block-${blockIndex}`
        // Only add if not already in the list
        if (!this.deleteMatterBridges.some(b => b.identifier === identifier)) {
          this.deleteMatterBridges.push({
            identifier,
            name: originalMatter.name || originalMatter.blockName || 'Matter Bridge',
            commissioned: matterInfo?.commissioned || originalMatter.commissioned || false,
          })
        }
      }
    }

    // Figure out if we are deleting at least one paired/commissioned bridge
    this.deletingPairedBridge = this.deleteBridges.some(b => b.paired)
    this.deletingCommissionedMatterBridge = this.deleteMatterBridges.some(b => b.commissioned)
  }

  private async getUnusedPort() {
    this.saveInProgress = true
    try {
      const lookup = await firstValueFrom(this.$api.get('/server/port/new'))
      return lookup.port
    } catch (e) {
      return Math.floor(Math.random() * (60000 - 30000 + 1) + 30000)
    } finally {
      this.saveInProgress = false
    }
  }

  private async getMatterBridgeInfo(index: number) {
    try {
      // Wait for child-bridges connection if not connected
      if (this.ioChild && !this.ioChild.socket.connected) {
        await firstValueFrom(this.ioChild.connected)
      }

      // Get Matter bridges status from WebSocket
      const matterBridges: any[] = await firstValueFrom(this.ioMatter.request('get-matter-bridges-status'))

      // Find the Matter bridge for this plugin
      const bridge = matterBridges.find(b => b.plugin === this.plugin.name)

      if (bridge && bridge.qrCode) {
        // Get the status from setMatterBridges if available
        let statusBridge = this.setMatterBridges.find(b => b.serialNumber === bridge.serialNumber || b.username === bridge.serialNumber)

        // If we don't find a match by serialNumber, try to match by plugin name (bridge may have new serialNumber after restart)
        if (!statusBridge && this.setMatterBridges.length > 0) {
          const existingBridge = this.setMatterBridges.find(b => b.plugin === this.plugin.name)
          if (existingBridge && existingBridge.serialNumber !== bridge.serialNumber) {
            // Update the existing bridge with new serialNumber
            existingBridge.serialNumber = bridge.serialNumber
            existingBridge.username = bridge.serialNumber
            statusBridge = existingBridge
          }
        }

        // Set Matter bridge info including status
        this.matterBridgeInfo.set(index, {
          qrCode: bridge.qrCode,
          manualPairingCode: bridge.manualPairingCode,
          serialNumber: bridge.serialNumber,
          commissioned: !!bridge.commissioned, // Ensure it's a boolean
          status: statusBridge?.status || bridge.status || 'unknown', // Include status from unified service or bridge status
        })
      } else if (bridge && bridge.serialNumber) {
        // Bridge exists but doesn't have QR code yet
        const statusBridge = this.setMatterBridges.find(b => b.serialNumber === bridge.serialNumber || b.username === bridge.serialNumber)

        // Set basic info with status but no QR code
        this.matterBridgeInfo.set(index, {
          serialNumber: bridge.serialNumber,
          commissioned: false,
          status: statusBridge?.status || 'unknown',
        })
      } else {
        // Bridge doesn't exist yet - don't show any pairing info
        // Don't set anything in matterBridgeInfo - this will hide the QR code section
      }
    } catch (error) {
      console.error('Failed to get Matter bridge info:', error)
      // Don't set anything on error - this will hide the QR code section
    }
  }

  private async getDeviceInfo(username: string) {
    try {
      // Remove colons from username for URL
      const usernameForUrl = username.replace(/:/g, '')
      this.deviceInfo[username] = await firstValueFrom(this.$api.get(`/child-bridges/${usernameForUrl}/pairing`))
    } catch (error) {
      console.error(error)
      this.deviceInfo[username] = false
    }
  }

  public async save() {
    this.saveInProgress = true

    try {
      await firstValueFrom(this.$api.post(`/config-editor/plugin/${encodeURIComponent(this.plugin.name)}`, this.configBlocks))

      // Delete unused bridges, so no bridges are orphaned
      for (const bridge of this.deleteBridges) {
        try {
          // Remove colons from username for URL
          const usernameForUrl = bridge.id.replace(/:/g, '')
          await firstValueFrom(this.$api.delete(`/child-bridges/${usernameForUrl}/pairing`))
        } catch (error) {
          console.error(error)
          this.$toastr.error(this.$translate.instant('settings.reset_bridge.error'), this.$translate.instant('toast.title_error'))
        }
      }

      this.$activeModal.close()
      this.$modal.open(RestartHomebridgeComponent, {
        size: 'lg',
        backdrop: 'static',
      })
    } catch (error) {
      console.error(error)
      this.$toastr.error(this.$translate.instant('config.failed_to_save_config'), this.$translate.instant('toast.title_error'))
    } finally {
      this.saveInProgress = false
    }
  }

  public openPluginConfig() {
    // Close the existing modal
    this.$activeModal.close()

    // Open the plugin config modal
    this.$plugin.settings({
      name: this.plugin.name,
      settingsSchema: true,
      links: {},
    } as Plugin)
  }

  private generateUsername() {
    const hexDigits = '0123456789ABCDEF'
    let username = '0E:'
    for (let i = 0; i < 5; i += 1) {
      username += hexDigits.charAt(Math.round(Math.random() * 15))
      username += hexDigits.charAt(Math.round(Math.random() * 15))
      if (i !== 4) {
        username += ':'
      }
    }
    return username
  }

  public openFullConfigEditor() {
    void this.$router.navigate(['/config'])
    this.$activeModal.close()
  }

  public dismissModal() {
    this.$activeModal.dismiss('Dismiss')
  }

  public closeModal() {
    this.$activeModal.close('Dismiss')
  }

  public async toggleHapBridge(enable: boolean) {
    const index = this.selectedBlock
    const block = this.configBlocks[Number(index)]
    this.enableHapBridge = enable
    this.enabledBlocks[Number(index)] = enable || this.enableMatterBridge

    if (enable) {
      const bridgeCache = this.bridgeCache.get(Number(index))
      block._bridge = {
        username: bridgeCache ? bridgeCache.username : this.generateUsername(),
        port: await this.getUnusedPort(),
        name: bridgeCache?.name,
        model: bridgeCache?.model,
        manufacturer: bridgeCache?.manufacturer,
        firmwareRevision: bridgeCache?.firmwareRevision,
        debugModeEnabled: bridgeCache?.debugModeEnabled,
        env: bridgeCache?.env || {},
      }

      if (this.deleteBridges.some(b => b.id === block._bridge.username)) {
        this.deleteBridges = this.deleteBridges.filter(b => b.id !== block._bridge.username)
      }

      this.bridgeCache.set(Number(index), block._bridge)
      this.hasHapConfig = true
      await this.getDeviceInfo(block._bridge.username)
    } else {
      if (block._bridge) {
        const originalBridge = this.originalBridges.find(b => b.username === block._bridge.username)
        if (originalBridge) {
          this.deleteBridges.push({
            id: block._bridge.username,
            bridgeName: block._bridge.name || originalBridge.displayName,
            paired: this.deviceInfo[block._bridge.username]?._isPaired,
            type: 'hap',
          })
        }
        delete block._bridge
        this.hasHapConfig = this.configBlocks.some(b => b._bridge?.username)
      }
    }

    this.deletingPairedBridge = this.deleteBridges.some(b => b.paired)
    this.deletingCommissionedMatterBridge = this.deleteMatterBridges.some(b => b.commissioned)
  }

  public async toggleMatterBridge(enable: boolean) {
    const index = this.selectedBlock
    const block = this.configBlocks[Number(index)]
    this.enableMatterBridge = enable
    this.enabledBlocks[Number(index)] = enable || this.enableHapBridge

    if (enable) {
      const matterCache = this.matterBridgeCache.get(Number(index))
      block._matter = matterCache || {
        name: undefined,
        port: undefined,
        debug: undefined,
      }
      this.hasMatterConfig = true
      // Ensure we have status data before getting Matter bridge info
      await this.refreshBridgeStatus()
      await this.getMatterBridgeInfo(Number(index))
    } else {
      // Save current values to cache before deleting
      if (block._matter) {
        this.matterBridgeCache.set(Number(index), { ...block._matter })
      }
      delete block._matter
      this.hasMatterConfig = this.configBlocks.some(b => b._matter)
    }

    // Update Matter bridge deletion tracking
    const originalMatter = this.originalMatterBridges.find(m => m.blockIndex === Number(index))

    if (!enable && originalMatter) {
      // Add to delete list if not already there
      const identifier = originalMatter.blockName || `block-${index}`
      if (!this.deleteMatterBridges.some(b => b.identifier === identifier)) {
        const matterInfo = this.matterBridgeInfo.get(Number(index))
        this.deleteMatterBridges.push({
          identifier,
          name: originalMatter.name || originalMatter.blockName || 'Matter Bridge',
          commissioned: matterInfo?.commissioned || originalMatter.commissioned || false,
        })
      }
    } else if (enable && this.deleteMatterBridges.length) {
      // Remove from delete list if we're re-enabling it
      const identifier = originalMatter?.blockName || `block-${index}`
      this.deleteMatterBridges = this.deleteMatterBridges.filter(b =>
        b.identifier !== identifier,
      )
    }

    this.deletingCommissionedMatterBridge = this.deleteMatterBridges.some(b => b.commissioned)
  }

  private updateChildBridgeStatus() {
    if (this.setChildBridges.length) {
      const statuses = this.setChildBridges.map(b => b.status)
      if (statuses.every((s: string) => s === 'ok')) {
        this.childBridgeStatus = 'ok'
      } else if (statuses.includes('pending')) {
        this.childBridgeStatus = 'pending'
      } else {
        this.childBridgeStatus = 'down'
      }
      this.allChildBridgesStopped = statuses.every((s: string) => s === 'down')
    } else if (this.configBlocks[this.selectedBlock]?._bridge?.username
      && this.deviceInfo[this.configBlocks[this.selectedBlock]._bridge.username]) {
      // If we have device info but no status updates from WebSocket yet, assume it's running
      this.childBridgeStatus = 'ok'
      this.allChildBridgesStopped = false
    }
  }

  private updateMatterBridgeStatus() {
    if (this.setMatterBridges.length) {
      const statuses = this.setMatterBridges.map(b => b.status)
      if (statuses.every((s: string) => s === 'ok')) {
        this.matterBridgeStatus = 'ok'
      } else if (statuses.includes('pending')) {
        this.matterBridgeStatus = 'pending'
      } else {
        this.matterBridgeStatus = 'down'
      }
      this.allMatterBridgesStopped = statuses.every((s: string) => s === 'down')
    } else if (this.matterBridgeInfo.get(+this.selectedBlock)) {
      // If we have Matter bridge info but no status updates from WebSocket yet, keep unknown status
      // Don't assume it's running as it might have been stopped
      if (this.matterBridgeStatus === 'unknown') {
        // Only set to 'ok' if we've never received any status
        this.matterBridgeStatus = 'pending'
      }
      // Keep the current allMatterBridgesStopped state
    }

    // Update status for the currently selected Matter bridge
    this.updateSelectedMatterBridgeStatus()
  }

  private updateSelectedMatterBridgeStatus() {
    // Get the status for the currently selected block's Matter bridge
    if (this.selectedBlock !== undefined && this.configBlocks[Number(this.selectedBlock)]?._matter) {
      const matterInfo = this.matterBridgeInfo.get(Number(this.selectedBlock))
      if (matterInfo) {
        // Use the status directly from matterBridgeInfo which is kept up to date
        this.matterBridgeStatus = matterInfo.status || 'unknown'
      } else {
        // No Matter bridge info yet
        this.matterBridgeStatus = 'unknown'
      }
    }
  }

  private async refreshBridgeStatus(forceRefresh = false) {
    try {
      // Clear cached status if forcing refresh
      if (forceRefresh) {
        this.setMatterBridges = []
        this.matterBridgeStatus = 'unknown'
        this.allMatterBridgesStopped = null
      }

      // Use unified child-bridges service for both HAP and Matter bridges
      if ((this.hasHapConfig || this.hasMatterConfig) && this.ioChild) {
        try {
          // Request ALL bridges from the unified service
          const allBridgeStatus = await firstValueFrom(this.ioChild.request('get-bridge-status'))

          // Filter HAP bridges matching this plugin's configured bridges
          if (this.hasHapConfig) {
            const configuredUsernames = this.configBlocks
              .filter(b => b._bridge?.username)
              .map(b => b._bridge.username)
            this.setChildBridges = allBridgeStatus.filter((bridge: any) =>
              bridge.type === 'hap' && configuredUsernames.includes(bridge.username))

            if (this.setChildBridges.length) {
              const statuses = this.setChildBridges.map(b => b.status)
              if (statuses.every((s: string) => s === 'ok')) {
                this.childBridgeStatus = 'ok'
              } else if (statuses.includes('pending')) {
                this.childBridgeStatus = 'pending'
              } else {
                this.childBridgeStatus = 'down'
              }
              this.allChildBridgesStopped = statuses.every((s: string) => s === 'down')
            }
          }

          // Filter Matter bridges matching this plugin
          if (this.hasMatterConfig) {
            this.setMatterBridges = allBridgeStatus.filter((bridge: any) =>
              bridge.type === 'matter' && bridge.plugin === this.plugin.name)

            if (this.setMatterBridges.length) {
              // Update status for all Matter bridge info entries
              let updatedCurrentBlock = false
              for (const [index, info] of this.matterBridgeInfo.entries()) {
                if (info) {
                  const bridge = this.setMatterBridges.find(b => b.serialNumber === info.serialNumber || b.username === info.serialNumber)
                  if (bridge) {
                    this.matterBridgeInfo.set(index, {
                      ...info,
                      status: bridge.status || 'unknown',
                    })
                    if (index === Number(this.selectedBlock)) {
                      updatedCurrentBlock = true
                    }
                  }
                }
              }

              // Trigger change detection if we updated the current block
              if (updatedCurrentBlock) {
                this.$cdr.detectChanges()
              }

              const statuses = this.setMatterBridges.map(b => b.status)
              if (statuses.every((s: string) => s === 'ok')) {
                this.matterBridgeStatus = 'ok'
              } else if (statuses.includes('pending')) {
                this.matterBridgeStatus = 'pending'
              } else {
                this.matterBridgeStatus = 'down'
              }
              this.allMatterBridgesStopped = statuses.every((s: string) => s === 'down')
            } else {
              // No Matter bridges found yet, keep current status
            }
          }
        } catch (err) {
          console.warn('Could not get bridge status:', err)
        }
      }
    } catch (error) {
      console.error('Failed to get bridge status:', error)
    }
  }

  public async doChildBridgeAction(action: 'start' | 'stop' | 'restart') {
    this.childBridgeRestartInProgress = true
    try {
      // If we don't have bridge info yet, use the configured bridges
      const bridgesToAction = this.setChildBridges.length > 0
        ? this.setChildBridges
        : this.configBlocks
            .filter(b => b._bridge?.username)
            .map(b => ({ username: b._bridge.username }))

      for (const bridge of bridgesToAction) {
        await firstValueFrom(this.ioChild.request(`${action}-child-bridge`, bridge.username))
      }

      if (action === 'restart') {
        this.$toastr.success(
          this.$translate.instant('plugins.manage.child_bridge_restart'),
          this.$translate.instant('toast.title_success'),
        )
      }

      // Refresh bridge status after action
      setTimeout(() => this.refreshBridgeStatus(), 2000)
    } catch (error) {
      console.error(error)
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

  public async doMatterBridgeAction(action: 'start' | 'stop' | 'restart') {
    this.matterBridgeRestartInProgress = true

    try {
      // For Matter bridges, we need to use the proper identifier
      const bridgesToAction = this.setMatterBridges.length > 0
        ? this.setMatterBridges
        : [{
            // Try to construct the proper identifier
            // If it's a platform, it would be plugin-platform
            // If it's an accessory, it would be plugin-accessory
            // Otherwise it's plugin-external
            identifier: this.configBlocks[Number(this.selectedBlock)]?.platform
              ? `${this.plugin.name}-${this.configBlocks[Number(this.selectedBlock)].platform}`
              : this.configBlocks[Number(this.selectedBlock)]?.accessory
                ? `${this.plugin.name}-${this.configBlocks[Number(this.selectedBlock)].accessory}`
                : `${this.plugin.name}-external`,
          }]

      for (const bridge of bridgesToAction) {
        // Use serialNumber as the username for Matter bridges
        const username = bridge.serialNumber || bridge.identifier
        await firstValueFrom(this.ioMatter.request(`${action}-matter-bridge`, username))

        // Update local status immediately after action
        let newStatus = 'unknown'
        if (action === 'stop') {
          newStatus = 'down'
        } else if (action === 'start') {
          newStatus = 'pending'
        } else if (action === 'restart') {
          newStatus = 'pending'
        }

        // Update the bridge status
        if (bridge) {
          bridge.status = newStatus
        }

        // Update matterBridgeInfo immediately
        const currentBlockIndex = Number(this.selectedBlock)
        const matterInfo = this.matterBridgeInfo.get(currentBlockIndex)
        if (matterInfo && (matterInfo.serialNumber === username || matterInfo.serialNumber === bridge.serialNumber)) {
          this.matterBridgeInfo.set(currentBlockIndex, {
            ...matterInfo,
            status: newStatus,
          })
        }
      }

      // Update the UI status immediately
      this.updateMatterBridgeStatus()
      this.updateSelectedMatterBridgeStatus()

      // Trigger change detection to update the UI
      this.$cdr.detectChanges()

      if (action === 'restart') {
        this.$toastr.success(
          this.$translate.instant('plugins.manage.matter_bridge_restart'),
          this.$translate.instant('toast.title_success'),
        )

        // For restart, we need to wait longer and force a full refresh
        // because the bridge might get new pairing credentials after restart
        setTimeout(() => {
          this.refreshBridgeStatus(true).then(() => {
            // After refresh, update the Matter bridge info again
            this.getMatterBridgeInfo(Number(this.selectedBlock)).then(() => {
              this.updateSelectedMatterBridgeStatus()
              this.$cdr.detectChanges()
            })
          })
        }, 8000)
      } else if (action === 'stop') {
        this.$toastr.success(
          this.$translate.instant('plugins.manage.matter_bridge_stopped'),
          this.$translate.instant('toast.title_success'),
        )
      } else if (action === 'start') {
        this.$toastr.success(
          this.$translate.instant('plugins.manage.matter_bridge_started'),
          this.$translate.instant('toast.title_success'),
        )
      }

      // Normal refresh for stop/start actions
      if (action !== 'restart') {
        const refreshDelay = action === 'start' ? 5000 : 2000
        setTimeout(() => this.refreshBridgeStatus(), refreshDelay)
      }
    } catch (error) {
      console.error(error)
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

  public async resetChildBridges() {
    // Close the current modal first
    this.$activeModal.dismiss('reset-accessories')

    const ref = this.$modal.open(ResetAccessoriesComponent, {
      size: 'lg',
      backdrop: 'static',
    })
    // Use configured bridges if setChildBridges is empty
    ref.componentInstance.childBridges = this.setChildBridges.length > 0
      ? this.setChildBridges
      : this.configBlocks
          .filter(b => b._bridge?.username)
          .map(b => ({ username: b._bridge.username, name: b._bridge.name || b.name || b.platform || b.accessory }))

    // Pass Matter bridges too
    ref.componentInstance.matterBridges = this.setMatterBridges.length > 0
      ? this.setMatterBridges
      : this.configBlocks
          .filter(b => b._matter)
          .map((b, i) => ({
            identifier: b.platform
              ? `${this.plugin.name}-${b.platform}`
              : b.accessory
                ? `${this.plugin.name}-${b.accessory}`
                : `${this.plugin.name}-external`,
            name: b._matter.name || b.name || b.platform || b.accessory || 'Matter Bridge',
            commissioned: this.matterBridgeInfo.get(i)?.commissioned || false,
          }))

    ref.componentInstance.plugin = this.plugin
    ref.componentInstance.fromBridgeConfig = true

    // If user dismisses the reset accessories modal, reopen bridge config
    ref.result.catch(() => {
      // User clicked cancel, reopen bridge config modal
      this.$plugin.bridgeSettings(this.plugin)
    })
  }

  /**
   * Open commissioning window for a Matter bridge
   */
  public async openCommissioningWindow(blockIndex: number) {
    this.commissioningActionInProgress.set(blockIndex, true)
    try {
      const bridge = this.setMatterBridges[0]
      if (!bridge) {
        this.$toastr.error('Matter bridge not found')
        return
      }

      const username = bridge.serialNumber || bridge.identifier
      const response = await firstValueFrom(
        this.ioMatter.request('open-commissioning-window', {
          bridgeId: username,
          duration: this.commissioningDuration * 60, // Convert minutes to seconds
        }),
      )

      if (response.success) {
        this.commissioningWindowOpen.set(blockIndex, true)
        this.commissioningInfo.set(blockIndex, {
          qrCode: response.qrCode,
          manualPairingCode: response.manualPairingCode,
          passcode: response.passcode,
          discriminator: response.discriminator,
          expiresAt: response.expiresAt,
        })

        // Set a timer to auto-close the UI after expiration
        const timer = setTimeout(() => {
          this.commissioningWindowOpen.set(blockIndex, false)
          this.commissioningInfo.delete(blockIndex)
          this.commissioningTimers.delete(blockIndex)
        }, this.commissioningDuration * 60 * 1000)

        this.commissioningTimers.set(blockIndex, timer)
        this.$toastr.success(`Commissioning window opened for ${this.commissioningDuration} minutes`)
      } else {
        this.$toastr.error(response.message || 'Failed to open commissioning window')
      }
    } catch (err) {
      console.error('Failed to open commissioning window:', err)
      this.$toastr.error('Failed to open commissioning window')
    } finally {
      this.commissioningActionInProgress.set(blockIndex, false)
    }
  }

  /**
   * Close commissioning window for a Matter bridge
   */
  public async closeCommissioningWindow(blockIndex: number) {
    this.commissioningActionInProgress.set(blockIndex, true)
    try {
      const bridge = this.setMatterBridges[0]
      if (!bridge) {
        this.$toastr.error('Matter bridge not found')
        return
      }

      const username = bridge.serialNumber || bridge.identifier
      const response = await firstValueFrom(
        this.ioMatter.request('close-commissioning-window', username),
      )

      if (response.success) {
        this.commissioningWindowOpen.set(blockIndex, false)
        this.commissioningInfo.delete(blockIndex)

        // Clear any existing timer
        const timer = this.commissioningTimers.get(blockIndex)
        if (timer) {
          clearTimeout(timer)
          this.commissioningTimers.delete(blockIndex)
        }

        this.$toastr.success('Commissioning window closed')
      } else {
        this.$toastr.error(response.message || 'Failed to close commissioning window')
      }
    } catch (err) {
      console.error('Failed to close commissioning window:', err)
      this.$toastr.error('Failed to close commissioning window')
    } finally {
      this.commissioningActionInProgress.set(blockIndex, false)
    }
  }

  /**
   * Get remaining time for commissioning window
   */
  public getCommissioningTimeRemaining(blockIndex: number): string {
    const info = this.commissioningInfo.get(blockIndex)
    if (!info || !info.expiresAt) {
      return 'Unknown'
    }

    const expiresAt = new Date(info.expiresAt)
    const now = new Date()
    const remaining = Math.max(0, expiresAt.getTime() - now.getTime())

    if (remaining === 0) {
      return 'Expired'
    }

    const minutes = Math.floor(remaining / 60000)
    const seconds = Math.floor((remaining % 60000) / 1000)
    return `${minutes}:${seconds.toString().padStart(2, '0')}`
  }

  /**
   * Format Matter pairing code with dashes (XXXX-XXX-XXXX format)
   */
  public formatMatterPairingCode(code: string | undefined): string {
    if (!code || code.length !== 11) {
      return code || ''
    }
    // Format as XXXX-XXX-XXXX
    return `${code.slice(0, 4)}-${code.slice(4, 7)}-${code.slice(7)}`
  }

  public ngOnDestroy() {
    // Clear all commissioning timers
    for (const timer of this.commissioningTimers.values()) {
      clearTimeout(timer)
    }
    this.commissioningTimers.clear()

    if (this.ioMatter) {
      this.ioMatter.socket.off('matter-bridge-status-update')
      this.ioMatter.end()
    }
    if (this.ioChild) {
      this.ioChild.socket.off('child-bridge-status-update')
      this.ioChild.end()
    }
  }
}
