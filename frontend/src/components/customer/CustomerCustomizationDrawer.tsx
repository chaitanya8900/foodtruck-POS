import { isItemVeg } from '@/lib/itemDiet';
import { useQrDesign } from '@/qr-design/branding';
import ModifierView from '@/qr-design/ModifierView';
import React, { useState, useEffect } from 'react';
import { MenuItem, ModifierGroup, CartItemModifier, SelectionType } from '@/types';

export interface CustomerCustomizationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  menuItem: MenuItem | null;
  initialModifiers?: CartItemModifier[];
  initialQuantity?: number;
  initialInstructions?: string;
  isEditing?: boolean;
  onAddToCart: (
    item: MenuItem,
    quantity: number,
    customizations: CartItemModifier[],
    instructions?: string
  ) => void;
  onUpdateCartItem?: (
    cartItemId: string,
    quantity: number,
    customizations: CartItemModifier[],
    instructions?: string
  ) => void;
  cartItemId?: string;
}

const emptyModifiers: CartItemModifier[] = [];

export const CustomerCustomizationDrawer: React.FC<CustomerCustomizationDrawerProps> = ({
  isOpen,
  onClose,
  menuItem,
  initialModifiers = emptyModifiers,
  initialQuantity = 1,
  initialInstructions = '',
  isEditing = false,
  onAddToCart,
  onUpdateCartItem,
  cartItemId,
}) => {
  const View = useQrDesign()?.modifierView ?? ModifierView;
  const [quantity, setQuantity] = useState(initialQuantity);
  const [selectedModifiers, setSelectedModifiers] = useState<CartItemModifier[]>([]);
  const [instructions, setInstructions] = useState(initialInstructions);
  const [validationError, setValidationError] = useState('');

  // Sync state when drawer opens or item changes
  useEffect(() => {
    if (menuItem && isOpen) {
      setQuantity(initialQuantity || 1);
      setInstructions(initialInstructions || '');
      setValidationError('');

      if (initialModifiers && initialModifiers.length > 0) {
        setSelectedModifiers(initialModifiers.filter((modifier) =>
          menuItem.modifierGroups?.some((group) => group.id === modifier.modifierGroupId &&
            group.options.some((option) => option.id === modifier.optionId && option.isAvailable))
        ));
      } else {
        // Auto-select required single-select options if any
        const defaults: CartItemModifier[] = [];
        if (menuItem.modifierGroups) {
          menuItem.modifierGroups.forEach((group) => {
            const isSingleGroup = group.selectionType === SelectionType.SINGLE || (group.selectionType as any) === 'SINGLE';
            if (group.isRequired && isSingleGroup && group.options.length > 0) {
              const firstOpt = group.options.find((o) => o.isAvailable);
              if (!firstOpt) return;
              defaults.push({
                modifierGroupId: group.id,
                modifierGroupName: group.name,
                optionId: firstOpt.id,
                optionName: firstOpt.name,
                price: Number(firstOpt.price ?? (firstOpt as any).additionalPrice ?? (firstOpt as any).additional_price ?? 0),
              });
            }
          });
        }
        setSelectedModifiers(defaults);
      }
    }
  }, [menuItem, isOpen, initialModifiers, initialQuantity, initialInstructions]);

  if (!isOpen || !menuItem) return null;

  const isVeg = isItemVeg(menuItem.name, menuItem.description);

  const handleSingleSelect = (group: ModifierGroup, optionId: string) => {
    const opt = group.options.find((o) => o.id === optionId);
    if (!opt?.isAvailable) return;

    setSelectedModifiers((prev) => {
      const filtered = prev.filter((m) => m.modifierGroupId !== group.id);
      return [
        ...filtered,
        {
          modifierGroupId: group.id,
          modifierGroupName: group.name,
          optionId: opt.id,
          optionName: opt.name,
          price: Number(opt.price || 0),
        },
      ];
    });
    setValidationError('');
  };

  const handleMultipleSelect = (group: ModifierGroup, optionId: string, checked: boolean) => {
    const opt = group.options.find((o) => o.id === optionId);
    if (!opt?.isAvailable) return;

    setSelectedModifiers((prev) => {
      if (checked) {
        const inThisGroup = prev.filter((m) => m.modifierGroupId === group.id);
        if (group.maxSelections && inThisGroup.length >= group.maxSelections) {
          return prev; // Hit max selections limit
        }
        return [
          ...prev,
          {
            modifierGroupId: group.id,
            modifierGroupName: group.name,
            optionId: opt.id,
            optionName: opt.name,
            price: Number(opt.price || 0),
          },
        ];
      } else {
        return prev.filter((m) => !(m.modifierGroupId === group.id && m.optionId === optionId));
      }
    });
    setValidationError('');
  };

  const modifierTotal = selectedModifiers.reduce((acc, m) => acc + m.price, 0);
  const basePrice = Number(menuItem.price || 0);
  const totalItemPrice = (basePrice + modifierTotal) * quantity;

  const handleConfirm = () => {
    // Validate required modifier groups
    if (menuItem.modifierGroups) {
      for (const group of menuItem.modifierGroups) {
        const count = selectedModifiers.filter((m) => m.modifierGroupId === group.id).length;
        if (group.isRequired && count === 0) {
          setValidationError(`Please select an option for "${group.name}"`);
          return;
        }
        if (group.minSelections && count < group.minSelections) {
          setValidationError(`Please choose at least ${group.minSelections} option(s) for "${group.name}"`);
          return;
        }
      }
    }

    if (isEditing && cartItemId && onUpdateCartItem) {
      onUpdateCartItem(cartItemId, quantity, selectedModifiers, instructions);
    } else {
      onAddToCart(menuItem, quantity, selectedModifiers, instructions);
    }
    onClose();
  };

  return <View
    menuItem={menuItem}
    isEditing={isEditing}
    isVeg={isVeg}
    selectedModifiers={selectedModifiers}
    instructions={instructions}
    setInstructions={setInstructions}
    validationError={validationError}
    totalItemPrice={totalItemPrice}
    onClose={onClose}
    handleConfirm={handleConfirm}
    handleSingleSelect={handleSingleSelect}
    handleMultipleSelect={handleMultipleSelect}
  />;
};

export default CustomerCustomizationDrawer;
