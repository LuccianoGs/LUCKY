export interface PluginFundingOption {
  type: string
  url: string
}

export interface Plugin {
  author: string
  description: string
  disabled: boolean
  displayName: string
  engines?: {
    node?: string
    homebridge?: string
  }
  funding?: PluginFundingOption[] | PluginFundingOption
  globalInstall: boolean
  hasChildBridges: boolean
  hasChildBridgesUnpaired: boolean
  hasMatterBridges?: boolean
  hasMatterBridgesUncommissioned?: boolean
  icon?: string
  installPath: string
  installedVersion: string
  isConfigured: boolean
  isConfiguredDynamicPlatform: boolean
  isHbMaintained: boolean
  isHbScoped: boolean
  lastUpdated?: string
  latestVersion: string
  links: {
    npm?: string
    homepage?: string
    bugs?: string
  }
  name: string
  newHbScope?: {
    from: string
    switch: string
    to: string
  }
  private: boolean
  publicPackage: boolean
  recommendChildBridge: boolean
  settingsSchema: boolean
  updateAvailable: boolean
  updateEngines?: null | {
    homebridge?: string
    node?: string
  }
  updateTag: null | string
  verifiedPlugin: boolean
  verifiedPlusPlugin: boolean
}

export interface ChildBridge {
  // Common fields
  identifier: string
  name: string
  plugin: string
  status: string
  type?: 'hap' | 'matter'
  manuallyStopped?: boolean
  pid?: number
  port?: number

  // HAP-specific fields
  username?: string
  pin?: string
  paired?: boolean
  setupUri?: string

  // Matter-specific fields
  passcode?: number
  discriminator?: number
  vendorId?: number
  productId?: number
  qrCode?: string
  manualPairingCode?: string
  serialNumber?: string
  deviceCount?: number
  commissioned?: boolean
}

export interface MatterBridge {
  type: 'matter'
  status: 'pending' | 'ok' | 'down'
  port?: number
  passcode?: number
  discriminator?: number
  vendorId?: number
  productId?: number
  qrCode?: string
  manualPairingCode?: string
  serialNumber?: string
  name: string
  plugin: string
  identifier: string
  deviceCount: number
  manuallyStopped?: boolean
  pid?: number
  commissioned?: boolean
}

export interface DeviceInfo {
  category: number
  configVersion: number
  displayName: string
  lastFirmwareVersion: string
  pincode: string
  setupID: string
  _category: string
  _id: string
  _isPaired: boolean
  _main: boolean
  _setupCode: string
  _username: string
}

export interface PluginConfigBlock {
  config: Record<string, any>
  name: string
  __uuid__: string
}

export interface PluginSchema {
  pluginAlias: string
  pluginType: 'platform' | 'accessory'
  strictValidation?: boolean
  singular?: boolean
  headerDisplay?: string
  footerDisplay?: string
  schema: any
  form?: any
  display?: any
}

export interface VersionData {
  version: string
  engines?: {
    homebridge?: string
    node?: string
  }
}
