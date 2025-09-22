/**
 * Matter Bridge Types
 *
 * These types define the interfaces for Matter bridge communication
 * between the UI and homebridge core.
 */

/**
 * Matter bridge status states
 */
export enum MatterBridgeStatus {
  /**
   * When the Matter bridge is loading or restarting
   */
  PENDING = 'pending',

  /**
   * The Matter bridge is online and ready for commissioning
   */
  OK = 'ok',

  /**
   * The bridge is shutting down or stopped
   */
  DOWN = 'down',
}

/**
 * Metadata for a Matter bridge instance
 */
export interface MatterBridgeMetadata {
  /** Bridge type identifier */
  type: 'matter'
  /** Current operational status */
  status: 'pending' | 'ok' | 'down'
  /** Matter server port */
  port?: number
  /** Matter passcode for commissioning */
  passcode?: number
  /** Matter discriminator for commissioning */
  discriminator?: number
  /** Matter vendor ID */
  vendorId?: number
  /** Matter product ID */
  productId?: number
  /** QR code payload for commissioning */
  qrCode?: string
  /** Manual pairing code for commissioning */
  manualPairingCode?: string
  /** Device serial number */
  serialNumber?: string
  /** Display name of the bridge */
  name: string
  /** Plugin identifier */
  plugin: string
  /** Unique identifier for this bridge instance */
  identifier: string
  /** Number of devices exposed by this bridge */
  deviceCount: number
  /** Whether the bridge was manually stopped */
  manuallyStopped?: boolean
  /** Process ID of the bridge if running as child process */
  pid?: number
  /** Whether the bridge has been commissioned */
  commissioned?: boolean
}

/**
 * Matter commissioning information
 */
export interface MatterCommissioningInfo {
  /** QR code payload for commissioning */
  qrCode?: string
  /** Manual pairing code for commissioning */
  manualPairingCode?: string
  /** Device serial number */
  serialNumber?: string
  /** Matter passcode */
  passcode?: number
  /** Matter discriminator */
  discriminator?: number
  /** Matter vendor ID */
  vendorId?: number
  /** Matter product ID */
  productId?: number
  /** Whether the device is commissioned */
  commissioned: boolean
}

/**
 * Matter accessory information
 */
export interface MatterAccessoryInfo {
  /** Unique identifier */
  uuid: string
  /** Display name */
  displayName: string
  /** HAP category */
  category: number
  /** Matter device information */
  matterInfo?: {
    /** Whether this is a bridged device */
    bridged: boolean
    /** Child bridge identifier if bridged */
    childBridge?: string
    /** Matter device type */
    deviceType?: string
  }
  /** HAP services */
  services?: Array<{
    type: string
    subtype?: string
    displayName?: string
    characteristics: Array<{
      type: string
      value: any
      props: any
    }>
  }>
}

/**
 * Matter accessories collection response
 */
export interface MatterAccessoriesResponse {
  /** Child bridge accessories indexed by bridge ID */
  children: { [bridgeId: string]: MatterAccessoryInfo[] }
}
