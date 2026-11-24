import React from 'react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { AlertCircle, ArrowRight } from 'lucide-react';

interface ConfirmPositionConflictModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  targetItemName: string;
  targetOrder: number;
  conflictingItemName?: string;
  scopeLabel?: string;
}

export const ConfirmPositionConflictModal: React.FC<ConfirmPositionConflictModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  targetItemName,
  targetOrder,
  conflictingItemName,
  scopeLabel = 'this section',
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Position Conflict"
      maxWidth="md"
    >
      <div className="space-y-4 pt-1">
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-amber-950">
              There is an item already in that particular position, do you want to force set the item position?
            </p>
            {conflictingItemName && (
              <p className="text-xs text-amber-800">
                <strong>"{conflictingItemName}"</strong> is currently at position{' '}
                <strong>#{targetOrder}</strong> in {scopeLabel}.
              </p>
            )}
          </div>
        </div>

        <div className="bg-[#FAF4F2] p-3 rounded-xl border border-[#EAD8C0] text-xs text-[#6B4F48] space-y-1.5">
          <p className="font-semibold text-[#3A0A0F]">
            What happens if you force set:
          </p>
          <div className="flex items-center gap-2 text-stone-700">
            <span className="font-bold text-[#5B0F1B]">"{targetItemName}"</span>
            <ArrowRight className="w-3.5 h-3.5 text-stone-400" />
            <span>takes position <strong>#{targetOrder}</strong></span>
          </div>
          <p className="text-[11px] text-stone-500">
            Items currently at position #{targetOrder} and above will shift to their next position (e.g. 1st goes to 2nd, 2nd goes to 3rd).
          </p>
        </div>

        <div className="pt-2 flex items-center justify-end gap-3 border-t border-[#EAD8C0]">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className="font-bold bg-[#5B0F1B] hover:bg-[#430B13] text-white"
          >
            Force Set Position
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default ConfirmPositionConflictModal;
