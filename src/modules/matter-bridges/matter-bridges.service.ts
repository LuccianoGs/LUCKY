import type {
  MatterAccessoriesResponse,
  MatterBridgeMetadata,
  MatterCommissioningInfo,
} from './matter-bridges.interfaces'

import { Injectable } from '@nestjs/common'

import { HomebridgeIpcService } from '../../core/homebridge-ipc/homebridge-ipc.service'

@Injectable()
export class MatterBridgesService {
  constructor(
    private readonly homebridgeIpcService: HomebridgeIpcService,
  ) {}

  /**
   * Return an array of Matter bridges
   */
  public async getMatterBridges(): Promise<MatterBridgeMetadata[]> {
    try {
      return await this.homebridgeIpcService.requestResponse('matterBridgeMetadataRequest', 'matterBridgeMetadataResponse') as MatterBridgeMetadata[]
    } catch (e) {
      return []
    }
  }

  /**
   * Socket Handler - Per Client
   * Start watching for Matter bridge status events
   * @param client
   */
  public async watchMatterBridgeStatus(client) {
    const listener = (data) => {
      client.emit('matter-bridge-status-update', data)
    }

    this.homebridgeIpcService.setMaxListeners(this.homebridgeIpcService.getMaxListeners() + 1)
    this.homebridgeIpcService.on('matterBridgeStatusUpdate', listener)

    // Cleanup on disconnect
    const onEnd = () => {
      client.removeAllListeners('end')
      client.removeAllListeners('disconnect')
      client.setMaxListeners(client.getMaxListeners() - 2)
      this.homebridgeIpcService.removeListener('matterBridgeStatusUpdate', listener)
      this.homebridgeIpcService.setMaxListeners(this.homebridgeIpcService.getMaxListeners() - 1)
    }

    client.setMaxListeners(client.getMaxListeners() + 2)
    client.on('end', onEnd.bind(this))
    client.on('disconnect', onEnd.bind(this))
  }

  /**
   * Start / stop / restart a Matter bridge
   * @param event
   * @param deviceId
   * @returns ok when done
   */
  public stopStartRestartMatterBridge(event: 'startMatterBridge' | 'stopMatterBridge' | 'restartMatterBridge', deviceId: string) {
    this.homebridgeIpcService.sendMessage(event, deviceId)
    return {
      ok: true,
    }
  }

  /**
   * Restart a Matter bridge
   * @param usernameOrIdentifier - Either the serialNumber (username) or identifier
   */
  public async restartMatterBridge(usernameOrIdentifier: string) {
    const identifier = await this.resolveIdentifier(usernameOrIdentifier)
    return this.stopStartRestartMatterBridge('restartMatterBridge', identifier)
  }

  /**
   * Stop a Matter bridge
   * @param usernameOrIdentifier - Either the serialNumber (username) or identifier
   */
  public async stopMatterBridge(usernameOrIdentifier: string) {
    const identifier = await this.resolveIdentifier(usernameOrIdentifier)
    return this.stopStartRestartMatterBridge('stopMatterBridge', identifier)
  }

  /**
   * Start a Matter bridge
   * @param usernameOrIdentifier - Either the serialNumber (username) or identifier
   */
  public async startMatterBridge(usernameOrIdentifier: string) {
    const identifier = await this.resolveIdentifier(usernameOrIdentifier)
    return this.stopStartRestartMatterBridge('startMatterBridge', identifier)
  }

  /**
   * Resolve serialNumber (username) to identifier
   * @param usernameOrIdentifier - Either serialNumber (HB-XXXXXXXX-XXXX) or identifier
   * @returns The identifier for the Matter bridge
   */
  private async resolveIdentifier(usernameOrIdentifier: string): Promise<string> {
    // If it looks like a serialNumber (HB-XXXXXXXX-XXXX format), resolve it
    if (usernameOrIdentifier.match(/^HB-[A-Z0-9]{8}-[A-Z0-9]{4}$/)) {
      const bridges = await this.getMatterBridges()
      const bridge = bridges.find(b => b.serialNumber === usernameOrIdentifier)
      if (!bridge) {
        throw new Error(`Matter bridge not found: ${usernameOrIdentifier}`)
      }
      return bridge.identifier
    }
    // Otherwise assume it's already an identifier
    return usernameOrIdentifier
  }

  /**
   * Get commissioning info for a Matter bridge
   * @param usernameOrIdentifier - Either the serialNumber (username) or identifier
   */
  public async getCommissioningInfo(usernameOrIdentifier: string): Promise<MatterCommissioningInfo> {
    if (!usernameOrIdentifier) {
      throw new Error('Username or identifier is required')
    }

    const identifier = await this.resolveIdentifier(usernameOrIdentifier)

    try {
      // Send the request with the identifier
      await this.homebridgeIpcService.sendMessage('matterCommissioningInfoRequest', identifier)

      // Wait for response
      return await this.homebridgeIpcService.requestResponse('matterCommissioningInfoRequest', 'matterCommissioningInfoResponse') as MatterCommissioningInfo
    } catch (e) {
      console.error(`Failed to get commissioning info for ${identifier}:`, e)
      return { commissioned: false }
    }
  }

  /**
   * Get Matter accessories for all bridges
   */
  public async getMatterAccessories(): Promise<MatterAccessoriesResponse> {
    try {
      return await this.homebridgeIpcService.requestResponse('matterAccessoriesRequest', 'matterAccessoriesResponse') as MatterAccessoriesResponse
    } catch (e) {
      console.error('Failed to get Matter accessories:', e)
      return { children: {} }
    }
  }

  /**
   * Get a specific Matter bridge by identifier
   */
  public async getMatterBridge(identifier: string): Promise<MatterBridgeMetadata | undefined> {
    if (!identifier) {
      return undefined
    }
    const bridges = await this.getMatterBridges()
    return bridges.find(bridge => bridge.identifier === identifier)
  }

  /**
   * Get Matter bridges for a specific plugin
   */
  public async getMatterBridgesForPlugin(pluginName: string): Promise<MatterBridgeMetadata[]> {
    const bridges = await this.getMatterBridges()
    return bridges.filter(bridge => bridge.plugin === pluginName)
  }

  /**
   * Open commissioning window for a Matter bridge
   */
  public async openCommissioningWindow(payload: { bridgeId: string, duration?: number }): Promise<any> {
    try {
      // Resolve the bridgeId if it's a serialNumber
      const identifier = await this.resolveIdentifier(payload.bridgeId)
      await this.homebridgeIpcService.sendMessage('matterOpenCommissioningWindow', { ...payload, bridgeId: identifier })
      return await this.homebridgeIpcService.requestResponse('matterCommissioningWindowRequest', 'matterCommissioningWindowResponse')
    } catch (e) {
      console.error('Failed to open commissioning window:', e)
      throw e
    }
  }

  /**
   * Close commissioning window for a Matter bridge
   * @param usernameOrIdentifier - Either the serialNumber (username) or identifier
   */
  public async closeCommissioningWindow(usernameOrIdentifier: string): Promise<any> {
    try {
      const identifier = await this.resolveIdentifier(usernameOrIdentifier)
      await this.homebridgeIpcService.sendMessage('matterCloseCommissioningWindow', identifier)
      return await this.homebridgeIpcService.requestResponse('matterCommissioningWindowRequest', 'matterCommissioningWindowResponse')
    } catch (e) {
      console.error('Failed to close commissioning window:', e)
      throw e
    }
  }

  /**
   * Get commissioning status for a Matter bridge
   * @param usernameOrIdentifier - Either the serialNumber (username) or identifier
   */
  public async getCommissioningStatus(usernameOrIdentifier: string): Promise<any> {
    try {
      const identifier = await this.resolveIdentifier(usernameOrIdentifier)
      await this.homebridgeIpcService.sendMessage('matterCommissioningStatusRequest', identifier)
      return await this.homebridgeIpcService.requestResponse('matterCommissioningStatusRequest', 'matterCommissioningStatusResponse')
    } catch (e) {
      console.error('Failed to get commissioning status:', e)
      throw e
    }
  }
}
