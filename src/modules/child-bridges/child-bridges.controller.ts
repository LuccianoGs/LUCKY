import { Body, Controller, Delete, Get, HttpCode, Param, Put, Query, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger'

import { AdminGuard } from '../../core/auth/guards/admin.guard'
import { ChildBridgeFilter } from './child-bridges.interfaces'
import { ChildBridgesService } from './child-bridges.service'

@ApiTags('Child Bridges')
@ApiBearerAuth()
@UseGuards(AuthGuard())
@Controller('child-bridges')
export class ChildBridgesController {
  constructor(
    private readonly childBridgesService: ChildBridgesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Get all child bridges (HAP, Matter, and External).',
    description: 'Returns bridges with username field. HAP/External bridges have MAC addresses with colons (e.g., 0E:AA:BB:CC:DD:EE). Matter bridges have serialNumbers (e.g., `HB-LR5QA8K2-A7F3`). When using usernames in URL paths, remove colons from MAC addresses.',
  })
  @ApiQuery({ name: 'filter', enum: ['all', 'hap', 'matter', 'external'], required: false })
  async getChildBridges(@Query('filter') filter?: ChildBridgeFilter) {
    return await this.childBridgesService.getChildBridges(filter || 'all')
  }

  @Get('hap')
  @ApiOperation({ summary: 'Get only HAP child bridges.' })
  async getHapChildBridges() {
    return await this.childBridgesService.getChildBridges('hap')
  }

  @Get('matter')
  @ApiOperation({ summary: 'Get only Matter child bridges.' })
  async getMatterChildBridges() {
    return await this.childBridgesService.getChildBridges('matter')
  }

  @Get('external')
  @ApiOperation({ summary: 'Get only External bridges (cameras, TVs, etc).' })
  async getExternalBridges() {
    return await this.childBridgesService.getChildBridges('external')
  }

  @Get('plugin/:pluginName')
  @ApiOperation({ summary: 'Get child bridges for a specific plugin.' })
  @ApiParam({ name: 'pluginName', type: 'string' })
  @ApiQuery({ name: 'filter', enum: ['all', 'hap', 'matter'], required: false })
  async getChildBridgesForPlugin(
    @Param('pluginName') pluginName: string,
    @Query('filter') filter?: ChildBridgeFilter,
  ) {
    return await this.childBridgesService.getChildBridgesForPlugin(pluginName, filter || 'all')
  }

  @Get(':username')
  @ApiOperation({ summary: 'Get a specific child bridge.' })
  @ApiParam({
    name: 'username',
    type: 'string',
    description: 'For **HAP/External**: username without colons (e.g. `0EAABBCCDDEE`), for **Matter**: username with dashes (e.g. `HB-LR5QA8K2-A7F3`).',
  })
  async getChildBridge(@Param('username') username: string) {
    return await this.childBridgesService.getChildBridge(username)
  }

  @Put(':username/restart')
  @ApiOperation({ summary: 'Restart a child bridge (HAP or Matter).' })
  @ApiParam({
    name: 'username',
    type: 'string',
    description: 'For **HAP/External**: username without colons (e.g. `0EAABBCCDDEE`), for **Matter**: username with dashes (e.g. `HB-LR5QA8K2-A7F3`).',
  })
  async restartChildBridge(@Param('username') username: string) {
    await this.childBridgesService.restartChildBridge(username)
    return { status: 'restarting', username }
  }

  @Put(':username/stop')
  @ApiOperation({ summary: 'Stop a child bridge (HAP or Matter).' })
  @ApiParam({
    name: 'username',
    type: 'string',
    description: 'For **HAP/External**: username without colons (e.g. `0EAABBCCDDEE`), for **Matter**: username with dashes (e.g. `HB-LR5QA8K2-A7F3`).',
  })
  async stopChildBridge(@Param('username') username: string) {
    await this.childBridgesService.stopChildBridge(username)
    return { status: 'stopped', username }
  }

  @Put(':username/start')
  @ApiOperation({ summary: 'Start a child bridge (HAP or Matter).' })
  @ApiParam({
    name: 'username',
    type: 'string',
    description: 'For **HAP/External**: username without colons (e.g. `0EAABBCCDDEE`), for **Matter**: username with dashes (e.g. `HB-LR5QA8K2-A7F3`).',
  })
  async startChildBridge(@Param('username') username: string) {
    await this.childBridgesService.startChildBridge(username)
    return { status: 'starting', username }
  }

  @Get(':username/pairing')
  @ApiOperation({ summary: 'Get pairing information for a child bridge.' })
  @ApiParam({
    name: 'username',
    type: 'string',
    description: 'For **HAP/External**: username without colons (e.g. `0EAABBCCDDEE`), for **Matter**: username with dashes (e.g. `HB-LR5QA8K2-A7F3`).',
  })
  async getChildBridgePairing(@Param('username') username: string) {
    return await this.childBridgesService.getChildBridgePairing(username)
  }

  @UseGuards(AdminGuard)
  @Delete(':username/pairing')
  @ApiOperation({ summary: 'Remove pairing for a child bridge.' })
  @ApiParam({
    name: 'username',
    type: 'string',
    description: 'For **HAP/External**: username without colons (e.g. `0EAABBCCDDEE`), for **Matter**: username with dashes (e.g. `HB-LR5QA8K2-A7F3`).',
  })
  @ApiQuery({ name: 'resetPairingInfo', type: Boolean, required: false })
  @HttpCode(204)
  async deleteChildBridgePairing(
    @Param('username') username: string,
    @Query('resetPairingInfo') resetPairingInfo?: string,
  ) {
    const resetPairingInfoBool = resetPairingInfo === 'true'
    await this.childBridgesService.deleteChildBridgePairing(username, resetPairingInfoBool)
  }

  @Get(':username/accessories')
  @ApiOperation({ summary: 'Get accessories for a child bridge.' })
  @ApiParam({
    name: 'username',
    type: 'string',
    description: 'For **HAP/External**: username without colons (e.g. `0EAABBCCDDEE`), for **Matter**: username with dashes (e.g. `HB-LR5QA8K2-A7F3`).',
  })
  async getChildBridgeAccessories(@Param('username') username: string) {
    return await this.childBridgesService.getChildBridgeAccessories(username)
  }

  @UseGuards(AdminGuard)
  @Delete(':username/accessories')
  @ApiOperation({ summary: 'Remove accessories for a child bridge.' })
  @ApiParam({
    name: 'username',
    type: 'string',
    description: 'For **HAP/External**: username without colons (e.g. `0EAABBCCDDEE`), for **Matter**: username with dashes (e.g. `HB-LR5QA8K2-A7F3`).',
  })
  @HttpCode(204)
  async deleteChildBridgeAccessories(@Param('username') username: string) {
    await this.childBridgesService.deleteChildBridgeAccessories(username)
  }

  @UseGuards(AdminGuard)
  @Delete()
  @ApiOperation({ summary: 'Remove multiple child bridges.' })
  @ApiBody({
    description: 'Array of bridges to remove. For **HAP/External**: username without colons (e.g. `0EAABBCCDDEE`), for **Matter**: username with dashes (e.g. `HB-LR5QA8K2-A7F3`).',
    type: 'array',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          username: { type: 'string', description: 'Bridge identifier' },
          resetPairingInfo: { type: 'boolean', description: 'Whether to reset pairing info' },
        },
      },
    },
  })
  @HttpCode(204)
  async deleteMultipleBridges(@Body() bridges: { username: string, resetPairingInfo?: boolean }[]) {
    await this.childBridgesService.deleteMultiplePairings(bridges)
  }

  @UseGuards(AdminGuard)
  @Delete('accessories')
  @ApiOperation({ summary: 'Remove accessories for multiple bridges.' })
  @ApiBody({
    description: 'Array of bridge usernames. For **HAP/External**: username without colons (e.g. `0EAABBCCDDEE`), for **Matter**: username with dashes (e.g. `HB-LR5QA8K2-A7F3`).',
    type: 'array',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          username: { type: 'string', description: 'Bridge identifier' },
        },
      },
    },
  })
  @HttpCode(204)
  async deleteMultipleAccessories(@Body() bridges: { username: string }[]) {
    await this.childBridgesService.deleteMultipleAccessories(bridges)
  }
}
