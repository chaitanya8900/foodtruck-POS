const test = require('node:test');
const assert = require('node:assert/strict');
const { generateCustomerReceipt } = require('../dist/templates/receipt');
const { generateKitchenOrderTicket } = require('../dist/templates/kot');
const { COMMANDS } = require('../dist/templates/escpos');
const { ConsolePrinter, UnknownDelivery } = require('../dist/printer');
const { JobProcessor } = require('../dist/jobProcessor');

const order = {
  orderNumber: 'INV42',
  tokenNo: '17',
  tableNo: '5',
  businessName: 'Oak',
  paymentMethod: 'UPI',
  paymentRef: 'PAYREF',
  subtotal: 50,
  discount: 4,
  taxAmount: 2,
  total: 48,
  isReprint: true,
  items: [
    {
      name: 'Lentil soup with roasted seasonal vegetables',
      quantity: 2,
      price: 25,
      lineTotal: 50,
      specialInstructions: 'No salt',
      customizations: ['Mint'],
    },
  ],
};

for (const width of [58, 80]) {
  test('KOT prints only supplied contact details on ' + width + ' mm paper', () => {
    for (const customerName of [undefined, 'Asha']) {
      for (const customerPhone of [undefined, '+91 98765 43210']) {
        const ticket = generateKitchenOrderTicket({ ...order, customerName, customerPhone }, width);
        for (const [label, value] of [['Name', customerName], ['Phone', customerPhone]]) {
          assert.equal(ticket.plainText.includes(label + ': '), Boolean(value));
          if (value) assert.ok(ticket.buffer.includes(Buffer.from(label + ': ' + value)));
        }
      }
    }
  });
  for (const [name, render, cut] of [
    ['bill', generateCustomerReceipt, COMMANDS.CUT_PARTIAL],
    ['kitchen', generateKitchenOrderTicket, COMMANDS.CUT_FULL],
  ]) {
    test(name + ' renders at ' + width + ' mm with optional cutter', () => {
      const output = render(order, width, true);
      assert.ok(output.buffer.subarray(0, 2).equals(COMMANDS.INIT));
      assert.ok(output.buffer.subarray(-4).equals(cut));
      assert.ok(!render(order, width, false).buffer.includes(cut));
      for (const line of output.plainText.split('\n')) {
        assert.ok(line.length <= (width === 58 ? 32 : 48));
        assert.ok(output.buffer.includes(Buffer.from(line)));
      }
      for (const value of [
        '[REPRINT]',
        'INV42',
        'TABLE: 5',
        ...(name === 'bill'
          ? ['Rs 50', 'Rs 48', 'Discount:', 'Rs 4', 'Rs 2', 'PAYREF', 'UPI']
          : ['No salt', 'MINT']),
      ])
        assert.ok(output.plainText.includes(value), value);
      const postpaid = render({...order,billingMode:'POSTPAID',tokenNo:null},width).plainText;
      assert.ok(!postpaid.includes('TOKEN'));
      assert.ok(postpaid.includes('TABLE: 5'));
      if (name === 'kitchen') assert.ok(!output.plainText.includes('Rs '));
    });
  }
}
test('known offline failure retries before submission, uncertain transfer stops immediately', async () => {
  for (const [fault, count, status] of [
    ['offline', 3, 'FAILED'],
    ['unknown', 1, 'UNKNOWN'],
  ]) {
    let calls = 0,
      result;
    const printer = new ConsolePrinter(fault);
    const processor = new JobProcessor(
      {
        print: async () => {
          calls++;
          return printer.transfer({ plainText: 'test' });
        },
      },
      {
        claim: async () => 2,
        finish: async (...args) => {
          result = args;
        },
      },
      3,
      1,
    );
    await processor.execute({ id: 'job', documentType: 'KOT', data: order });
    assert.equal(calls, count);
    assert.deepEqual(result.slice(0, 3), ['job', 2, status]);
  }
});
test('a rejected claim cannot write and a lost completion cannot repeat delivery', async () => {
  let writes = 0;
  const device = {
    print: async () => {
      writes++;
      return 'SUBMITTED';
    },
  };
  const job = { id: 'job', data: order, documentType: 'CUSTOMER_RECEIPT' };
  await assert.rejects(
    new JobProcessor(device, {
      claim: async () => {
        throw Error('already claimed');
      },
    }).execute(job),
  );
  assert.equal(writes, 0);
  await assert.rejects(
    new JobProcessor(device, {
      claim: async () => 1,
      finish: async () => {
        throw Error('offline');
      },
    }).execute(job),
  );
  assert.equal(writes, 1);
});

test('USB driver contract checks paper, writes bulk bytes, releases the interface and distinguishes uncertain errors', async () => {
  const { UsbPrinter } = require('../dist/printer');
  let status = 0x18,
    submitted,
    releases = 0,
    closes = 0,
    unplug = false;
  const out = {
    direction: 'out',
    transferType: 2,
    transfer(bytes, callback) {
      submitted = bytes;
      callback(unplug ? Error('unplugged') : undefined);
    },
  };
  const device = {
    busNumber: 1,
    portNumbers: [2],
    deviceDescriptor: { idVendor: 1, idProduct: 2 },
    configDescriptor: {
      interfaces: [
        [
          {
            bInterfaceClass: 7,
            bAlternateSetting: 0,
            bInterfaceNumber: 4,
            endpoints: [{ bEndpointAddress: 1, bmAttributes: 2 }],
          },
        ],
      ],
    },
    open() {},
    close() {
      closes++;
    },
    interface(i) {
      assert.equal(i, 4);
      return {
        claim() {},
        isKernelDriverActive: () => false,
        endpoints: [out],
        release(all, cb) {
          releases++;
          cb();
        },
      };
    },
    controlTransfer(type, req, value, index, size, cb) {
      cb(null, Buffer.from([status]));
    },
  };
  const usb = new UsbPrinter(() => [device]),
    config = { usbId: '0001:0002@1-2' };
  const bytes = Buffer.from('slip');
  await usb.transfer(config);
  assert.equal(submitted, undefined);
  status = 0x38;
  await assert.rejects(usb.transfer(config, bytes), /out of paper/);
  assert.equal(submitted, undefined);
  status = 0x18;
  await usb.transfer(config, bytes);
  assert.equal(submitted, bytes);
  unplug = true;
  await assert.rejects(usb.transfer(config, bytes), UnknownDelivery);
  assert.equal(closes, 4);
  assert.equal(releases, 4);
  await assert.rejects(new UsbPrinter(() => []).transfer(config), /unavailable/);
});
