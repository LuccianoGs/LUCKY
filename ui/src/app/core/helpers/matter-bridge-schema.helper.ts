import { TranslateService } from '@ngx-translate/core'

/**
 * Creates the JSON schema definition for Matter configuration
 * @param translate - The translation service for localized strings
 * @returns Matter schema object
 */
export function createMatterBridgeSchema(translate: TranslateService) {
  return {
    type: 'object',
    additionalProperties: false,
    title: translate.instant('settings.matter.title'),
    properties: {
      name: {
        type: 'string',
        title: translate.instant('settings.matter.name'),
        description: translate.instant('settings.matter.name_desc'),
      },
      port: {
        type: 'number',
        title: translate.instant('accessories.bridge_port'),
        description: translate.instant('settings.matter.port_desc'),
        minimum: 1025,
        maximum: 65534,
      },
      vendorId: {
        type: 'number',
        title: translate.instant('settings.matter.vendor_id'),
        description: translate.instant('settings.matter.vendor_id_desc'),
        minimum: 1,
        maximum: 65534,
      },
      productId: {
        type: 'number',
        title: translate.instant('settings.matter.product_id'),
        description: translate.instant('settings.matter.product_id_desc'),
        minimum: 1,
        maximum: 65534,
      },
      debug: {
        type: 'boolean',
        title: translate.instant('child_bridge.config.debug'),
        default: false,
      },
    },
  }
}
