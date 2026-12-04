import net from 'node:net';

import { AppConfig } from './config';
import { DocumentType, GeneratedPrintOutput, PrinterType } from './types';
import { generateCustomerReceipt } from './templates/receipt';
import { generateKitchenOrderTicket } from './templates/kot';

export type DeviceConfig = {
  interfaceType: PrinterType;
  ip: string;
  port: number;
  usbId?: string;
  paperWidth: 58 | 80;
  autoCut: boolean;
  enabled?: boolean;
};
export interface Routing {
  setupMode: 'single' | 'dual';
  counterPrinter: DeviceConfig;
  kitchenPrinter: DeviceConfig;
}

// Once transfer has started, even a driver error cannot establish how much paper was printed.
export class UnknownDelivery extends Error {}
export type Delivery = 'SIMULATED' | 'SUBMITTED';

// Keep the native driver optional on development hosts that only use TCP or simulation.
interface UsbEndpoint {
  direction: string;
  transferType: number;
  timeout: number;
  transfer(bytes: Buffer, callback: (error?: Error) => void): void;
}
interface UsbDevice {
  busNumber: number;
  deviceAddress: number;
  portNumbers?: number[];
  timeout: number;
  deviceDescriptor: { idVendor: number; idProduct: number };
  configDescriptor?: {
    interfaces: Array<
      Array<{
        bInterfaceClass: number;
        bAlternateSetting: number;
        bInterfaceNumber: number;
        endpoints: Array<{ bEndpointAddress: number; bmAttributes: number }>;
      }>
    >;
  };
  open(): void;
  close(): void;
  interface(number: number): {
    isKernelDriverActive(): boolean;
    detachKernelDriver(): void;
    attachKernelDriver(): void;
    claim(): void;
    endpoints: UsbEndpoint[];
    release(closeEndpoints: boolean, callback: (err?: Error) => void): void;
  };
  controlTransfer(
    type: number,
    request: number,
    value: number,
    index: number,
    length: number,
    callback: (err?: Error | null, data?: Buffer) => void,
  ): void;
}

function listDevices(): UsbDevice[] {
  try {
    return require('usb').getDeviceList();
  } catch {
    throw new Error('USB driver unavailable. Install the optional usb package and libusb on the agent.');
  }
}

function usbPrinters(devices = listDevices()) {
  return devices.flatMap((device) => {
    const descriptor = device.configDescriptor?.interfaces
      .flat()
      .find(
        (iface) =>
          iface.bInterfaceClass === 7 &&
          iface.bAlternateSetting === 0 &&
          iface.endpoints.some((ep) => (ep.bEndpointAddress & 128) === 0 && (ep.bmAttributes & 3) === 2),
      );
    if (!descriptor) return [];
    const model = [device.deviceDescriptor.idVendor, device.deviceDescriptor.idProduct]
      .map((n) => n.toString(16).padStart(4, '0'))
      .join(':');
    const id = model + '@' + device.busNumber + '-' + (device.portNumbers?.join('.') || device.deviceAddress);
    return [{ id, label: 'USB printer ' + id, device, number: descriptor.bInterfaceNumber }];
  });
}

export function discoverUsb() {
  return usbPrinters().map(({ id, label }) => ({ id, label }));
}

export class UsbPrinter {
  constructor(private readonly devices = listDevices) {}
  async transfer(config: DeviceConfig, bytes?: Buffer) {
    const printers = usbPrinters(this.devices()).filter((p) => !config.usbId || p.id === config.usbId);
    if (printers.length !== 1)
      throw new Error(
        printers.length
          ? 'Select a specific USB printer.'
          : 'USB printer unavailable. Check its cable, permissions and driver.',
      );
    const { device, number } = printers[0];
    device.open();
    let iface: ReturnType<UsbDevice['interface']> | undefined;
    let detached = false,
      claimed = false,
      writing = false;
    try {
      iface = device.interface(number);
      if (process.platform === 'linux' && iface.isKernelDriverActive()) {
        iface.detachKernelDriver();
        detached = true;
      }
      iface.claim();
      claimed = true;
      const out = iface.endpoints.find((ep) => ep.direction === 'out' && ep.transferType === 2);
      if (!out) throw new Error('USB bulk output endpoint is unavailable.');
      device.timeout = 1000;
      // USB Printer Class GET_PORT_STATUS. Some devices omit this optional diagnostic.
      const status = await new Promise<number | undefined>((resolve) =>
        device.controlTransfer(0xa1, 1, 0, number, 1, (err, data) =>
          resolve(!err && Buffer.isBuffer(data) ? data[0] : undefined),
        ),
      );
      if (status !== undefined && (status & 0x20 || !(status & 0x10) || !(status & 0x08))) {
        throw new Error(
          status & 0x20 ? 'USB printer is out of paper.' : 'USB printer is offline or reports an error.',
        );
      }
      if (bytes) {
        out.timeout = 5000;
        writing = true;
        await new Promise<void>((resolve, reject) =>
          out.transfer(bytes, (err) => (err ? reject(new UnknownDelivery(err.message)) : resolve())),
        );
      }
    } catch (error) {
      if (writing) throw new UnknownDelivery(error instanceof Error ? error.message : String(error));
      throw error;
    } finally {
      try {
        try {
          if (claimed)
            await new Promise<void>((resolve, reject) =>
              iface!.release(true, (err) => (err ? reject(err) : resolve())),
            );
        } finally {
          try {
            if (detached) iface!.attachKernelDriver();
          } finally {
            device.close();
          }
        }
      } catch (error) {
        if (writing) throw new UnknownDelivery('USB disconnected during release. Check the paper.');
        throw error;
      }
    }
  }
}

export class NetworkPrinter {
  async transfer(config: DeviceConfig, bytes?: Buffer) {
    const socket = new net.Socket();
    let writing = false;
    try {
      await new Promise<void>((resolve, reject) => {
        const fail = (message: string) => reject(writing ? new UnknownDelivery(message) : new Error(message));
        socket.setTimeout(4000, () => fail('Printer connection timed out.'));
        socket.once('error', (err) => fail(err.message));
        socket.once('close', () => fail('Printer closed the connection.'));
        socket.connect(config.port, config.ip, () => {
          if (!bytes) return resolve();
          writing = true;
          socket.end(bytes, (err?: Error | null) => (err ? fail(err.message) : resolve()));
        });
      });
    } finally {
      socket.destroy();
    }
  }
}

export class ConsolePrinter {
  constructor(private readonly fault = process.env.PRINT_SIMULATOR_FAULT) {}
  async transfer(output?: GeneratedPrintOutput) {
    if (this.fault === 'offline') throw new Error('Simulator disconnected before transfer.');
    if (output) {
      if (this.fault === 'unknown') throw new UnknownDelivery('Simulator interrupted during transfer.');
      if (process.env.NODE_ENV === 'production') console.log('[SIMULATED] Document rendered');
      else console.log('[SIMULATED]\n' + output.plainText);
    }
  }
}

export class PrinterManager {
  private readonly fallback: Routing;
  private routing: Routing;
  private readonly simulator = new ConsolePrinter();
  constructor(config: AppConfig) {
    const device: DeviceConfig = {
      interfaceType: config.printerType,
      ip: config.printerIp,
      port: config.printerPort,
      paperWidth: config.paperWidth === 58 ? 58 : 80,
      autoCut: true,
    };
    this.fallback = this.routing = { setupMode: 'single', counterPrinter: device, kitchenPrinter: device };
  }
  configure(value?: Routing | null) {
    this.routing = value || this.fallback;
  }

  async print(type: DocumentType, data: unknown, routing = this.routing): Promise<Delivery> {
    const device =
      type === 'KOT' && routing.setupMode === 'dual' ? routing.kitchenPrinter : routing.counterPrinter;
    if (device.enabled === false) throw new Error('The configured printer is disabled.');
    const render = type === 'KOT' ? generateKitchenOrderTicket : generateCustomerReceipt;
    const output = render(data, device.paperWidth, device.autoCut);
    if (device.interfaceType === 'console') {
      await this.simulator.transfer(output);
      return 'SIMULATED';
    }
    if (device.interfaceType === 'usb') await new UsbPrinter().transfer(device, output.buffer);
    else if (device.interfaceType === 'network') await new NetworkPrinter().transfer(device, output.buffer);
    else throw new Error('Unsupported printer connection');
    return 'SUBMITTED';
  }
  async probe(config = this.routing) {
    const devices =
      config.setupMode === 'dual' ? [config.counterPrinter, config.kitchenPrinter] : [config.counterPrinter];
    const messages = [];
    for (const device of devices) {
      if (device.interfaceType === 'network') await new NetworkPrinter().transfer(device);
      else if (device.interfaceType === 'usb') await new UsbPrinter().transfer(device);
      else await this.simulator.transfer();
      messages.push(
        device.interfaceType === 'console'
          ? 'Simulator ready'
          : device.interfaceType === 'usb'
            ? 'USB printer accessible'
            : 'TCP connection accepted',
      );
    }
    return messages.join(' / ');
  }
  async testPrint(target: 'counter' | 'kitchen' | 'all', routing = this.routing) {
    const data = {
      businessName: 'Printer test',
      orderNumber: 'TEST',
      tokenNo: 'TEST',
      orderType: 'TAKEAWAY',
      items: [{ name: 'Test item', quantity: 1, price: 10 }],
      subtotal: 10,
      taxAmount: 0,
      total: 10,
      paymentMethod: 'TEST',
    };
    const types: DocumentType[] =
      target === 'all' ? ['CUSTOMER_RECEIPT', 'KOT'] : [target === 'kitchen' ? 'KOT' : 'CUSTOMER_RECEIPT'];
    const results = [];
    for (const type of types) {
      const outcome = await this.print(type, data, routing);
      results.push(
        (type === 'KOT' ? 'KOT' : 'Token') + (outcome === 'SIMULATED' ? ' simulated on agent' : ' submitted to printer; check the paper'),
      );
    }
    return results.join('. ');
  }
}
