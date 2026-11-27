import { isIP } from 'node:net';
import { z } from 'zod';
import { DEFAULT_PRINTER_CONFIG } from '../types';

const device = z
  .object({
    name: z.string().max(200),
    interfaceType: z.enum(['usb', 'network', 'console']),
    ip: z.string(),
    port: z.number().int().min(1).max(65535),
    paperWidth: z.union([z.literal(58), z.literal(80)]),
    autoCut: z.boolean(),
    usbId: z.string().max(160).optional(),
    enabled: z.boolean(),
    copies: z.number().int().min(1).max(5),
  })
  .refine((d) => d.interfaceType !== 'network' || isIP(d.ip) > 0, 'Enter a valid printer IP address');

export function parsePrinterConfig(value: any) {
  const defaults = DEFAULT_PRINTER_CONFIG;
  return z
    .object({
      setupMode: z.enum(['single', 'dual']),
      counterPrinter: device,
      kitchenPrinter: device,
      autoPrintReceipt: z.boolean(),
      autoPrintKOT: z.boolean(),
      printCustomerCopy: z.boolean(),
      printMerchantCopy: z.boolean(),
      buzzerEnabled: z.boolean(),
    })
    .refine((config) => {
      if (config.setupMode !== 'dual') return true;
      const a = config.counterPrinter,
        b = config.kitchenPrinter;
      if (a.interfaceType === 'usb' && b.interfaceType === 'usb')
        return Boolean(a.usbId && b.usbId && a.usbId !== b.usbId);
      if (a.interfaceType === 'network' && b.interfaceType === 'network')
        return a.ip !== b.ip || a.port !== b.port;
      return true;
    }, 'Choose two distinct printer addresses or USB devices for separate printers.')
    .parse({
      ...defaults,
      ...value,
      counterPrinter: { ...defaults.counterPrinter, ...value?.counterPrinter },
      kitchenPrinter: { ...defaults.kitchenPrinter, ...value?.kitchenPrinter },
    });
}
