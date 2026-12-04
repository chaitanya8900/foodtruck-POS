import { qrModeKey } from './qrMode.service';
import prisma from '../prisma';
import { ForbiddenError } from '../middleware/errorHandler';

const keys = { dineIn: 'qr_dine_in_enabled', takeaway: 'qr_takeaway_enabled' } as const;
export const contactKeys = { name: 'qr_online_require_name', phone: 'qr_online_require_phone' } as const;

export function onlineContact(settings: Array<{ setting_key: string; setting_value: string }>) {
  const enabled = (key: string) => settings.some(row => row.setting_key === key && row.setting_value === 'true');
  return { name: enabled(contactKeys.name), phone: enabled(contactKeys.phone) };
}

export const qrServicePreferences = {
  where: { setting_key: { in: [...Object.values(keys), ...Object.values(contactKeys), qrModeKey] } },
  select: { setting_key: true, setting_value: true }
};

export function qrServices(business: {
  is_dine_in_enabled: boolean;
  is_takeaway_enabled: boolean;
  settings: Array<{ setting_key: string; setting_value: string }>;
}) {
  function availability(service: keyof typeof keys, branchEnabled: boolean) {
    const preference = business.settings.find(s => s.setting_key === keys[service]);
    return { branchEnabled, enabled: branchEnabled && preference?.setting_value !== 'false' };
  }
  return {
    dineIn: availability('dineIn', business.is_dine_in_enabled),
    takeaway: availability('takeaway', business.is_takeaway_enabled)
  };
}

export async function setQrService(businessId: string, service: keyof typeof keys, enabled: boolean) {
  const business = await prisma.business.findUniqueOrThrow({
    where: { id: businessId }, select: { is_dine_in_enabled: true, is_takeaway_enabled: true }
  });
  const branchEnabled = service === 'dineIn' ? business.is_dine_in_enabled : business.is_takeaway_enabled;
  if (enabled && !branchEnabled) {
    throw new ForbiddenError('Your super admin has disabled this service for the branch. They must enable it before you can offer it on the QR menu.');
  }
  const setting_key = keys[service];
  await prisma.businessSetting.upsert({
    where: { business_id_setting_key: { business_id: businessId, setting_key } },
    create: { business_id: businessId, setting_key, setting_value: String(enabled) },
    update: { setting_value: String(enabled) }
  });
}
