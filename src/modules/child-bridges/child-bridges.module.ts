import { forwardRef, Module } from '@nestjs/common'
import { PassportModule } from '@nestjs/passport'

import { ConfigModule } from '../../core/config/config.module'
import { HomebridgeIpcModule } from '../../core/homebridge-ipc/homebridge-ipc.module'
import { LoggerModule } from '../../core/logger/logger.module'
import { AccessoriesModule } from '../accessories/accessories.module'
import { MatterBridgesModule } from '../matter-bridges/matter-bridges.module'
import { ServerModule } from '../server/server.module'
import { ChildBridgesController } from './child-bridges.controller'
import { ChildBridgesGateway } from './child-bridges.gateway'
import { ChildBridgesService } from './child-bridges.service'

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    LoggerModule,
    ConfigModule,
    AccessoriesModule,
    HomebridgeIpcModule,
    MatterBridgesModule,
    forwardRef(() => ServerModule),
  ],
  providers: [
    ChildBridgesService,
    ChildBridgesGateway,
  ],
  controllers: [
    ChildBridgesController,
  ],
  exports: [
    ChildBridgesService,
  ],
})
export class ChildBridgesModule {}
