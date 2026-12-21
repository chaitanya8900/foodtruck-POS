import { dictionary } from '@zxcvbn-ts/language-common';
import { z } from 'zod';

const commonPasswords = new Set(dictionary['passwords-common']);
export const newPassword = z.string()
  .refine(value => Array.from(value).length >= 15, 'Use at least 15 characters for the password.')
  .refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Use at most 72 UTF-8 bytes for the password.')
  .refine(value => !commonPasswords.has(value.trim().toLowerCase()) && !/^(.)\1+$/us.test(value),
    'Choose a less common password or passphrase.');
