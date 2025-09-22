import { UseGuards } from '@nestjs/common'
import { SubscribeMessage, WebSocketGateway, WsException } from '@nestjs/websockets'

import { WsGuard } from '../../core/auth/guards/ws.guard'
import { ChildBridgesService } from './child-bridges.service'

@UseGuards(WsGuard)
@WebSocketGateway({
  namespace: '/child-bridges',
  allowEIO3: true,
  cors: {
    origin: ['http://localhost:8080', 'http://localhost:4200'],
    credentials: true,
  },
})
export class ChildBridgesGateway {
  constructor(
    private childBridgesService: ChildBridgesService,
  ) {}

  @SubscribeMessage('get-homebridge-child-bridge-status')
  async getChildBridges() {
    try {
      // Legacy endpoint - returns only HAP bridges for backward compatibility
      return await this.childBridgesService.getHapChildBridges()
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('get-bridge-status')
  async getBridgeStatus(client, payload?: { filter?: 'all' | 'hap' | 'matter' }) {
    try {
      // Unified endpoint - returns all bridges with optional filter
      return await this.childBridgesService.getChildBridges(payload?.filter || 'all')
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('monitor-child-bridge-status')
  async watchChildBridgeStatus(client) {
    // Legacy - monitors only HAP child bridges
    this.childBridgesService.watchChildBridgeStatus(client)
  }

  @SubscribeMessage('monitor-bridge-status')
  async watchBridgeStatus(client) {
    // Unified - monitors both HAP and Matter bridges
    this.childBridgesService.watchChildBridgeStatus(client)
    // Also watch Matter bridge status
    this.childBridgesService.watchMatterBridgeStatus(client)
  }

  @SubscribeMessage('restart-child-bridge')
  async restartChildBridge(client, payload) {
    try {
      // Legacy endpoint
      return this.childBridgesService.restartChildBridge(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('restart-bridge')
  async restartBridge(client, payload) {
    try {
      // Unified endpoint
      return this.childBridgesService.restartChildBridge(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('stop-child-bridge')
  async stopChildBridge(client, payload) {
    try {
      // Legacy endpoint
      return this.childBridgesService.stopChildBridge(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('stop-bridge')
  async stopBridge(client, payload) {
    try {
      // Unified endpoint
      return this.childBridgesService.stopChildBridge(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('start-child-bridge')
  async startChildBridge(client, payload) {
    try {
      // Legacy endpoint
      return this.childBridgesService.startChildBridge(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('start-bridge')
  async startBridge(client, payload) {
    try {
      // Unified endpoint
      return this.childBridgesService.startChildBridge(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }
}
