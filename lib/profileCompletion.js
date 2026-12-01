import { formatAddressLine } from './bangladeshLocations.js';

/**
 * Calculates profile completion strictly from core/required customer data.
 * Optional fields (birthday, gender) NEVER reduce the percentage or appear as missing.
 */
export function computeProfileCompletion(user = {}, customerProfile = {}, addresses = []) {
  const hasAddressList = Array.isArray(addresses) && addresses.length > 0;
  const hasLegacyAddress = Boolean(formatAddressLine(user?.address).trim());
  const topSize = customerProfile?.sizePreferences?.topSize || '';
  const bottomSize = customerProfile?.sizePreferences?.bottomSize || '';

  const checks = [
    {
      key: 'name',
      label: 'Full Name',
      completed: Boolean(String(user?.name || '').trim().length >= 2),
      actionTab: 'profile',
      hint: 'Add your full name',
    },
    {
      key: 'email',
      label: 'Email Address',
      completed: Boolean(String(user?.email || '').trim()),
      actionTab: 'profile',
      hint: 'Account email',
    },
    {
      key: 'phone',
      label: 'Phone Number',
      completed: Boolean(String(user?.phone || '').trim()),
      actionTab: 'profile',
      hint: 'Add phone for courier updates',
    },
    {
      key: 'avatar',
      label: 'Profile Photo',
      completed: Boolean(String(user?.avatar || user?.photoURL || '').trim()),
      actionTab: 'profile',
      hint: 'Upload a profile photo',
    },
    {
      key: 'address',
      label: 'Delivery Address',
      completed: hasAddressList || hasLegacyAddress,
      actionTab: 'addresses',
      hint: 'Save a delivery address',
    },
    {
      key: 'sizePreferences',
      label: 'Clothing Size Preference',
      completed: Boolean(String(topSize).trim() || String(bottomSize).trim()),
      actionTab: 'profile',
      hint: 'Select your top or bottom size',
    },
  ];

  const completedCount = checks.filter((c) => c.completed).length;
  const score = Math.round((completedCount / checks.length) * 100);
  const missingItems = checks.filter((c) => !c.completed);

  return {
    score,
    completedCount,
    totalRequired: checks.length,
    missingItems,
  };
}
