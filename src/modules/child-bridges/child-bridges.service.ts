import type { MatterBridgeMetadata } from '../matter-bridges/matter-bridges.interfaces'

import * as path from 'node:path'

import { Injectable, NotFoundException } from '@nestjs/common'
import * as fs from 'fs-extra'

import { ConfigService } from '../../core/config/config.service'
import { HomebridgeIpcService } from '../../core/homebridge-ipc/homebridge-ipc.service'
import { Logger } from '../../core/logger/logger.service'
import { AccessoriesService } from '../accessories/accessories.service'
import { MatterBridgesService } from '../matter-bridges/matter-bridges.service'
import { ServerService } from '../server/server.service'
import { ChildBridgeFilter, HapChildBridge, UnifiedChildBridge } from './child-bridges.interfaces'

@Injectable()
export class ChildBridgesService {
  private readonly logger = new Logger(ChildBridgesService.name)

  constructor(
    private readonly homebridgeIpcService: HomebridgeIpcService,
    private readonly accessoriesService: AccessoriesService,
    private readonly matterBridgesService: MatterBridgesService,
    private readonly serverService: ServerService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Return an array of HAP child bridges (legacy method)
   */
  public async getHapChildBridges(): Promise<HapChildBridge[]> {
    try {
      return await this.homebridgeIpcService.requestResponse('childBridgeMetadataRequest', 'childBridgeMetadataResponse') as HapChildBridge[]
    } catch (e) {
      return []
    }
  }

  /**
   * Return an array of unified child bridges (HAP, Matter, and External) with optional filtering
   */
  public async getChildBridges(filter: ChildBridgeFilter = 'all'): Promise<UnifiedChildBridge[]> {
    const bridges: UnifiedChildBridge[] = []

    // Get HAP child bridges
    if (filter === 'all' || filter === 'hap') {
      const hapBridges = await this.getHapChildBridges()
      bridges.push(...hapBridges.map(bridge => this.convertHapToUnified(bridge)))
    }

    // Get Matter bridges
    if (filter === 'all' || filter === 'matter') {
      const matterBridges = await this.matterBridgesService.getMatterBridges()
      bridges.push(...matterBridges.map(bridge => this.convertMatterToUnified(bridge)))
    }

    // Get External bridges (cameras, TVs, etc)
    if (filter === 'all' || filter === 'external') {
      const externalBridges = await this.getExternalBridges()
      bridges.push(...externalBridges.map(bridge => this.convertExternalToUnified(bridge)))
    }

    return bridges
  }

  /**
   * Get external bridges (cameras, TVs, etc) from device pairings
   */
  private async getExternalBridges(): Promise<any[]> {
    try {
      // Get all device pairings
      const allPairings = await this.serverService.getDevicePairings()

      // Filter for external bridges (not HAP child bridges and not the main bridge)
      const hapBridges = await this.getHapChildBridges()
      const hapUsernames = hapBridges
        .map(b => b.username)
        .filter(u => u) // Filter out undefined usernames
        .map(u => u.toUpperCase())

      return allPairings.filter((pairing: any) => {
        const username = pairing.id?.toUpperCase()
        // It's external if it's not a HAP child bridge and not the main bridge
        return username
          && !hapUsernames.includes(username)
          && pairing.category !== undefined
          && pairing.name !== 'Homebridge'
      })
    } catch (e) {
      return []
    }
  }

  /**
   * Get a specific child bridge by username
   * @param username - For HAP: MAC address with or without colons. For Matter: serialNumber
   */
  public async getChildBridge(username: string): Promise<UnifiedChildBridge | undefined> {
    // Try to find in HAP bridges first
    const hapBridges = await this.getHapChildBridges()
    // For HAP bridges, try both with and without colons
    const hapBridge = hapBridges.find((b) => {
      if (!b.username)
        return false
      const normalizedBridgeUsername = b.username.replace(/:/g, '')
      const normalizedSearchUsername = username.replace(/:/g, '')
      return normalizedBridgeUsername === normalizedSearchUsername || b.username === username
    })
    if (hapBridge) {
      return this.convertHapToUnified(hapBridge)
    }

    // Try to find in Matter bridges (using serialNumber which maps to username)
    const matterBridges = await this.matterBridgesService.getMatterBridges()
    const matterBridge = matterBridges.find(b => b.serialNumber === username)
    if (matterBridge) {
      return this.convertMatterToUnified(matterBridge)
    }

    // Try to find in External bridges
    const externalBridges = await this.getExternalBridges()
    const externalBridge = externalBridges.find(b =>
      (b.id && b.id === username) || (b.username && b.username === username),
    )
    if (externalBridge) {
      return this.convertExternalToUnified(externalBridge)
    }

    return undefined
  }

  /**
   * Get child bridges for a specific plugin
   */
  public async getChildBridgesForPlugin(pluginName: string, filter: ChildBridgeFilter = 'all'): Promise<UnifiedChildBridge[]> {
    const allBridges = await this.getChildBridges(filter)
    return allBridges.filter(bridge => bridge.plugin === pluginName)
  }

  /**
   * Socket Handler - Per Client
   * Start watching for child bridge status events
   * @param client
   */
  public async watchChildBridgeStatus(client) {
    const listener = (data) => {
      client.emit('child-bridge-status-update', data)
    }

    this.homebridgeIpcService.setMaxListeners(this.homebridgeIpcService.getMaxListeners() + 1)
    this.homebridgeIpcService.on('childBridgeStatusUpdate', listener)

    // Cleanup on disconnect
    const onEnd = () => {
      client.removeAllListeners('end')
      client.removeAllListeners('disconnect')
      client.setMaxListeners(client.getMaxListeners() - 2)
      this.homebridgeIpcService.removeListener('childBridgeStatusUpdate', listener)
      this.homebridgeIpcService.setMaxListeners(this.homebridgeIpcService.getMaxListeners() - 1)
    }

    client.setMaxListeners(client.getMaxListeners() + 2)
    client.on('end', onEnd.bind(this))
    client.on('disconnect', onEnd.bind(this))
  }

  /**
   * Socket Handler - Per Client
   * Start watching for Matter bridge status events
   * @param client
   */
  public async watchMatterBridgeStatus(client) {
    return this.matterBridgesService.watchMatterBridgeStatus(client)
  }

  /**
   * Start / stop / restart a HAP child bridge
   * @param event
   * @param deviceId - MAC address with or without colons
   * @returns ok when done
   */
  public stopStartRestartChildBridge(event: 'startChildBridge' | 'stopChildBridge' | 'restartChildBridge', deviceId: string) {
    // If deviceId is a MAC address without colons (12 chars), add them back for HAP
    if (deviceId.length === 12 && /^[0-9A-F]{12}$/i.test(deviceId)) {
      deviceId = deviceId.match(/.{1,2}/g).join(':')
    }

    this.homebridgeIpcService.sendMessage(event, deviceId)

    setTimeout(() => {
      this.accessoriesService.resetInstancePool()
    }, 5000)

    return {
      ok: true,
    }
  }

  /**
   * Restart a single child bridge (supports HAP, Matter, and External)
   */
  public async restartChildBridge(deviceId: string) {
    // Check bridge type
    const bridge = await this.getChildBridge(deviceId)

    if (bridge) {
      if (bridge.type === 'matter') {
        // For Matter bridges, deviceId is the serialNumber
        await this.matterBridgesService.restartMatterBridge(deviceId)
        return { ok: true }
      } else if (bridge.type === 'external') {
        // External bridges can't be restarted from here
        throw new Error('External bridges cannot be restarted')
      }
    }

    // Otherwise treat as HAP bridge
    return this.stopStartRestartChildBridge('restartChildBridge', deviceId)
  }

  /**
   * Stop a single child bridge (supports HAP, Matter, and External)
   */
  public async stopChildBridge(deviceId: string) {
    // Check bridge type
    const bridge = await this.getChildBridge(deviceId)

    if (bridge) {
      if (bridge.type === 'matter') {
        // For Matter bridges, deviceId is the serialNumber
        await this.matterBridgesService.stopMatterBridge(deviceId)
        return { ok: true }
      } else if (bridge.type === 'external') {
        // External bridges can't be stopped from here
        throw new Error('External bridges cannot be stopped')
      }
    }

    // Otherwise treat as HAP bridge
    return this.stopStartRestartChildBridge('stopChildBridge', deviceId)
  }

  /**
   * Start a single child bridge (supports HAP, Matter, and External)
   */
  public async startChildBridge(deviceId: string) {
    // Check bridge type
    const bridge = await this.getChildBridge(deviceId)

    if (bridge) {
      if (bridge.type === 'matter') {
        // For Matter bridges, deviceId is the serialNumber
        await this.matterBridgesService.startMatterBridge(deviceId)
        return { ok: true }
      } else if (bridge.type === 'external') {
        // External bridges can't be started from here
        throw new Error('External bridges cannot be started')
      }
    }

    // Otherwise treat as HAP bridge
    return this.stopStartRestartChildBridge('startChildBridge', deviceId)
  }

  /**
   * Get pairing information for a specific bridge
   */
  public async getChildBridgePairing(username: string) {
    const bridge = await this.getChildBridge(username)

    if (!bridge) {
      // Bridge not found in running bridges, but might exist in config
      // For HAP bridges, try to get pairing info directly from persist files
      // Normalize the username to remove colons for the deviceId
      const deviceId = username.replace(/:/g, '')
      try {
        // Try to get pairing info from persist files directly
        return await this.serverService.getDevicePairingById(deviceId)
      } catch (error) {
        // If that fails too, throw the not found error
        throw new NotFoundException(`Bridge with username ${username} not found`)
      }
    }

    if (bridge.type === 'matter') {
      // For Matter bridges, get commissioning info using serialNumber
      return await this.matterBridgesService.getCommissioningInfo(username)
    } else {
      // For HAP and External bridges, get pairing info
      // Ensure we pass the username without colons
      const deviceId = bridge.username.replace(/:/g, '')
      return await this.serverService.getDevicePairingById(deviceId)
    }
  }

  /**
   * Remove pairing for a specific bridge
   */
  public async deleteChildBridgePairing(username: string, resetPairingInfo = false) {
    const bridge = await this.getChildBridge(username)
    if (!bridge) {
      throw new NotFoundException(`Bridge with username ${username} not found`)
    }

    if (bridge.type === 'matter') {
      // For Matter bridges, we need to clear the persistent storage
      // to reset the commissioning state
      await this.resetMatterBridgeCommissioning(username)
    } else {
      // For HAP bridges, use the server service
      return await this.serverService.deleteDevicePairing(bridge.username, resetPairingInfo)
    }
  }

  /**
   * Get accessories for a specific bridge
   */
  public async getChildBridgeAccessories(username: string) {
    const bridge = await this.getChildBridge(username)
    if (!bridge) {
      throw new NotFoundException(`Bridge with username ${username} not found`)
    }

    if (bridge.type === 'matter') {
      // For Matter bridges, get Matter accessories
      const accessories = await this.matterBridgesService.getMatterAccessories()
      // Filter for this specific bridge if needed
      return accessories
    } else {
      // For HAP bridges, get cached accessories
      const cachedAccessories = await this.serverService.getCachedAccessories()
      // Filter for accessories from this bridge
      return cachedAccessories.filter((acc: any) =>
        acc.context?.controller === bridge.username
        || acc._associatedHAPConnection?.username === bridge.username,
      )
    }
  }

  /**
   * Remove accessories for a specific bridge
   */
  public async deleteChildBridgeAccessories(username: string) {
    const bridge = await this.getChildBridge(username)
    if (!bridge) {
      throw new NotFoundException(`Bridge with username ${username} not found`)
    }

    if (bridge.type === 'matter') {
      // Matter bridges handle accessories differently
      throw new Error('Removing Matter bridge accessories is not yet implemented')
    } else {
      // For HAP bridges, delete cached accessories
      return await this.serverService.deleteDeviceAccessories(bridge.username)
    }
  }

  /**
   * Convert HAP bridge to unified format
   */
  private convertHapToUnified(hapBridge: HapChildBridge): UnifiedChildBridge {
    return {
      ...hapBridge,
      type: 'hap' as const,
    }
  }

  /**
   * Convert Matter bridge to unified format
   */
  private convertMatterToUnified(matterBridge: MatterBridgeMetadata): UnifiedChildBridge {
    return {
      // Use serialNumber as username for Matter bridges
      username: matterBridge.serialNumber,
      name: matterBridge.name,
      plugin: matterBridge.plugin,
      status: matterBridge.status,
      type: 'matter' as const,
      manuallyStopped: matterBridge.manuallyStopped,
      pid: matterBridge.pid,
      port: matterBridge.port,

      // Matter-specific fields
      passcode: matterBridge.passcode,
      discriminator: matterBridge.discriminator,
      vendorId: matterBridge.vendorId,
      productId: matterBridge.productId,
      qrCode: matterBridge.qrCode,
      manualPairingCode: matterBridge.manualPairingCode,
      serialNumber: matterBridge.serialNumber,
      deviceCount: matterBridge.deviceCount,
      commissioned: matterBridge.commissioned,
    }
  }

  /**
   * Convert External bridge to unified format
   */
  private convertExternalToUnified(externalBridge: any): UnifiedChildBridge {
    return {
      username: externalBridge.id || externalBridge.username,
      name: externalBridge.name,
      status: externalBridge.paired ? 'ok' : 'pending',
      type: 'external' as const,
      paired: externalBridge.paired,
      category: externalBridge.category,
      isExternal: true,
      // External bridges don't have plugins
      plugin: undefined,
    }
  }

  /**
   * Delete pairings for multiple bridges
   */
  public async deleteMultiplePairings(bridges: { username: string, resetPairingInfo?: boolean }[]) {
    // Separate Matter bridges from HAP/External bridges
    const matterBridges: string[] = []
    const hapBridges: { id: string, resetPairingInfo: boolean }[] = []

    for (const bridge of bridges) {
      // Check if this is a Matter bridge (serialNumber format like HB-XXXXXXXX-XXXX)
      if (bridge.username.match(/^HB-[A-Z0-9]{8}-[A-Z0-9]{4}$/)) {
        matterBridges.push(bridge.username)
      } else {
        // HAP/External bridge - convert username to the format expected by server service (without colons)
        hapBridges.push({
          id: bridge.username.replace(/:/g, ''),
          resetPairingInfo: bridge.resetPairingInfo || false,
        })
      }
    }

    // Handle Matter bridges separately
    for (const serialNumber of matterBridges) {
      try {
        await this.resetMatterBridgeCommissioning(serialNumber)
      } catch (error) {
        this.logger.error(`Failed to reset Matter bridge ${serialNumber}:`, error)
      }
    }

    // Handle HAP/External bridges
    if (hapBridges.length > 0) {
      return await this.serverService.deleteDevicesPairing(hapBridges)
    }
  }

  /**
   * Delete accessories for multiple bridges
   */
  public async deleteMultipleAccessories(bridges: { username: string }[]) {
    // Separate Matter bridges from HAP/External bridges
    const matterBridges: string[] = []
    const hapBridges: { id: string }[] = []

    for (const bridge of bridges) {
      // Check if this is a Matter bridge (serialNumber format like HB-XXXXXXXX-XXXX)
      if (bridge.username.match(/^HB-[A-Z0-9]{8}-[A-Z0-9]{4}$/)) {
        matterBridges.push(bridge.username)
      } else {
        // HAP/External bridge - convert username to the format expected by server service (without colons)
        hapBridges.push({
          id: bridge.username.replace(/:/g, ''),
        })
      }
    }

    // For Matter bridges, we just need to restart them after clearing storage
    // The resetMatterBridgeCommissioning already handles this
    for (const serialNumber of matterBridges) {
      try {
        // Matter bridges don't have a separate "clear accessories" operation
        // Their accessories are part of the commissioning data
        this.logger.log(`Matter bridge ${serialNumber} accessories will be cleared with commissioning reset`)
      } catch (error) {
        this.logger.error(`Failed to handle Matter bridge ${serialNumber}:`, error)
      }
    }

    // Handle HAP/External bridges
    if (hapBridges.length > 0) {
      return await this.serverService.deleteDevicesAccessories(hapBridges)
    }
  }

  /**
   * Reset Matter bridge commissioning by clearing persistent storage
   * This effectively factory resets the Matter bridge
   */
  private async resetMatterBridgeCommissioning(serialNumber: string) {
    try {
      // Get the Matter bridge to find its identifier
      const bridges = await this.matterBridgesService.getMatterBridges()
      const bridge = bridges.find(b => b.serialNumber === serialNumber)

      if (!bridge) {
        throw new NotFoundException(`Matter bridge with username ${serialNumber} not found`)
      }

      // First, stop the Matter bridge to prevent it from accessing storage during deletion
      this.logger.log(`Stopping Matter bridge ${bridge.name} (${serialNumber}) before reset`)
      await this.matterBridgesService.stopMatterBridge(bridge.identifier)

      // Wait a moment for the bridge to fully stop
      await new Promise(resolve => setTimeout(resolve, 2000))

      // Construct the path to Matter storage
      const storagePath = this.configService.storagePath
      const matterStoragePath = path.join(storagePath, '.matter')

      // The storage is organized by plugin and identifier: `${plugin}-${identifier}-matter`
      const primaryStoragePath = path.join(matterStoragePath, `${bridge.plugin}-${bridge.identifier}-matter`)

      this.logger.log(`Resetting Matter bridge commissioning for ${bridge.name} (${serialNumber})`)
      this.logger.debug(`Checking for Matter storage at: ${primaryStoragePath}`)

      // Check if the storage directory exists
      if (await fs.pathExists(primaryStoragePath)) {
        // Remove the Matter storage directory
        await fs.remove(primaryStoragePath)
        this.logger.log(`Cleared Matter storage at: ${primaryStoragePath}`)
      } else {
        // Try alternative paths in case the storage structure is different
        const alternativePaths = [
          path.join(matterStoragePath, `node-${bridge.identifier}-matter`),
          path.join(matterStoragePath, `node-${bridge.identifier}`),
          path.join(matterStoragePath, bridge.identifier),
          path.join(matterStoragePath, `${bridge.identifier}-matter`),
        ]

        for (const altPath of alternativePaths) {
          if (await fs.pathExists(altPath)) {
            await fs.remove(altPath)
            this.logger.log(`Cleared Matter storage at: ${altPath}`)
            break
          }
        }
      }

      // After clearing storage, start the Matter bridge with fresh state
      this.logger.log(`Starting Matter bridge ${bridge.name} with fresh state`)
      await this.matterBridgesService.startMatterBridge(bridge.identifier)

      this.logger.success(`Successfully reset Matter bridge ${bridge.name} (${serialNumber})`)
    } catch (error) {
      this.logger.error('Failed to reset Matter bridge commissioning:', error)
      throw error
    }
  }
}
