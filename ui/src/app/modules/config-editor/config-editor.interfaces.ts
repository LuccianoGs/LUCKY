export interface PluginHapBridge {
  username: string
  port?: number
  pin?: string
  name?: string
  manufacturer?: string
  model?: string
  firmwareRevision?: string
  env?: {
    DEBUG?: string
    NODE_OPTIONS?: string
  }
}

interface PluginMatterBridge {
  name?: string
  port?: number
  debug?: boolean
}

export interface PlatformConfig {
  platform: string
  name?: string
  _bridge?: PluginHapBridge
  _matter?: PluginMatterBridge
  [key: string]: any
}

export interface AccessoryConfig {
  accessory: string
  name: string
  _bridge?: PluginHapBridge
  _matter?: PluginMatterBridge
  [key: string]: any
}

export interface HomebridgeConfig {
  bridge: {
    username: string
    pin: string
    name: string
    port: number
    advertiser?: 'avahi' | 'resolved' | 'ciao' | 'bonjour-hap'
    bind?: string | string[]
    manufacturer?: string
    model?: string
    firmwareRevision?: string
  }
  mdns?: {
    interface?: string | string[]
    legacyAdvertiser?: boolean
  }
  ports?: {
    start?: number
    end?: number
  }
  platforms?: PlatformConfig[]
  accessories?: AccessoryConfig[]
  plugins?: string[]
  disabledPlugins?: string[]
}

export interface ChildBridgeToRestart {
  name: string
  username: string
  type?: 'hap' | 'matter'
}

export interface ConfigRestoreBackup {
  id: string
  timestamp: string
  file: string
}
