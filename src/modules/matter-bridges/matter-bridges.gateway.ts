import { UseGuards } from '@nestjs/common'
import { SubscribeMessage, WebSocketGateway, WsException } from '@nestjs/websockets'

import { WsGuard } from '../../core/auth/guards/ws.guard'
import { MatterBridgesService } from './matter-bridges.service'

@UseGuards(WsGuard)
@WebSocketGateway({
  namespace: '/matter-bridges',
  allowEIO3: true,
  cors: {
    origin: ['http://localhost:8080', 'http://localhost:4200'],
    credentials: true,
  },
})
export class MatterBridgesGateway {
  constructor(
    private matterBridgesService: MatterBridgesService,
  ) {}

  @SubscribeMessage('get-matter-bridges-status')
  async getMatterBridges() {
    try {
      return await this.matterBridgesService.getMatterBridges()
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('monitor-matter-bridges')
  async watchMatterBridgeStatus(client) {
    this.matterBridgesService.watchMatterBridgeStatus(client)
  }

  @SubscribeMessage('restart-matter-bridge')
  async restartMatterBridge(client, payload) {
    try {
      return this.matterBridgesService.restartMatterBridge(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('stop-matter-bridge')
  async stopMatterBridge(client, payload) {
    try {
      return this.matterBridgesService.stopMatterBridge(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('start-matter-bridge')
  async startMatterBridge(client, payload) {
    try {
      return this.matterBridgesService.startMatterBridge(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('get-matter-commissioning-info')
  async getCommissioningInfo(client, payload) {
    try {
      return await this.matterBridgesService.getCommissioningInfo(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('get-matter-accessories')
  async getMatterAccessories() {
    try {
      return await this.matterBridgesService.getMatterAccessories()
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('open-commissioning-window')
  async openCommissioningWindow(client, payload) {
    try {
      return await this.matterBridgesService.openCommissioningWindow(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('close-commissioning-window')
  async closeCommissioningWindow(client, payload) {
    try {
      return await this.matterBridgesService.closeCommissioningWindow(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }

  @SubscribeMessage('get-commissioning-status')
  async getCommissioningStatus(client, payload) {
    try {
      return await this.matterBridgesService.getCommissioningStatus(payload)
    } catch (e) {
      return new WsException(e.message)
    }
  }
}
