/**
 * Unified interface for HAP, Matter, and External child bridges
 */
export interface UnifiedChildBridge {
  // Common fields for all bridge types
  username: string // Primary identifier for all bridge types
  name: string
  plugin?: string // Optional for external bridges
  status: 'pending' | 'ok' | 'down'
  type: 'hap' | 'matter' | 'external'
  manuallyStopped?: boolean
  pid?: number
  port?: number

  // HAP and External bridge fields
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

  // External bridge specific
  category?: string // For external accessories like camera, TV
  isExternal?: boolean
}

/**
 * HAP Child Bridge type for internal use
 */
export interface HapChildBridge {
  username: string
  name: string
  plugin: string
  status: 'pending' | 'ok' | 'down'
  manuallyStopped?: boolean
  pid?: number
  port?: number
  pin: string
  paired?: boolean
  setupUri?: string
}

/**
 * External Bridge type for cameras, TVs, etc
 */
export interface ExternalBridge {
  username: string
  name: string
  pin?: string
  paired?: boolean
  category?: string
  status?: string
}

/**
 * Filter type for querying child bridges
 */
export type ChildBridgeFilter = 'all' | 'hap' | 'matter' | 'external'
