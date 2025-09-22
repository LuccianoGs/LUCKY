import { Module } from '@nestjs/common'
import { PassportModule } from '@nestjs/passport'

import { ConfigModule } from '../../core/config/config.module'
import { HomebridgeIpcModule } from '../../core/homebridge-ipc/homebridge-ipc.module'
import { LoggerModule } from '../../core/logger/logger.module'
import { MatterBridgesGateway } from './matter-bridges.gateway'
import { MatterBridgesService } from './matter-bridges.service'

@Module({
  imports: [
    LoggerModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    HomebridgeIpcModule,
    ConfigModule,
  ],
  providers: [
    MatterBridgesService,
    MatterBridgesGateway,
  ],
  exports: [
    MatterBridgesService,
  ],
})
export class MatterBridgesModule {}
