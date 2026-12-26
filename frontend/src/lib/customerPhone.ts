export function validCustomerPhone(input: string) {
  const phone = input.trim();
  const digits = phone.replace(/\D/g, '');
  return phone.length <= 24 && /^\+?[0-9 ()-]+$/.test(phone)
    && /^\d{7,15}$/.test(digits) && /[1-9]/.test(digits);
}
