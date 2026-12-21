import React from 'react';
import { ArrowUp, ArrowDown, Plus, Trash2, PlusCircle, Layers, CheckCircle2 } from 'lucide-react';
import { ModifierGroup, ModifierOption, SelectionType } from '@/types';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';

interface ModifierManagementProps {
  modifierGroups: ModifierGroup[];
  onChange: (groups: ModifierGroup[]) => void;
}

export const ModifierManagement: React.FC<ModifierManagementProps> = ({
  modifierGroups,
  onChange,
}) => {
  const moveGroup = (index: number, offset: -1 | 1) => {
    const updated = [...modifierGroups];
    const destination = index + offset;
    if (destination < 0 || destination >= updated.length) return;
    [updated[index], updated[destination]] = [updated[destination], updated[index]];
    onChange(updated);
  };

  const handleAddGroup = () => {
    const newGroup: ModifierGroup = {
      id: `temp-${Date.now()}`,
      businessId: '',
      name: 'Customization Group',
      selectionType: SelectionType.SINGLE,
      minSelections: 1,
      maxSelections: 1,
      isRequired: true,
      options: [
        {
          id: `opt-${Date.now()}-1`,
          modifierGroupId: `temp-${Date.now()}`,
          name: 'Regular',
          price: 0,
          isAvailable: true,
          displayOrder: 0,
        },
      ],
    };
    const updated = [...modifierGroups, newGroup];
    onChange(updated);
  };

  const handleRemoveGroup = (index: number) => {
    const updated = modifierGroups.filter((_, i) => i !== index);
    onChange(updated);
  };

  const handleUpdateGroup = (index: number, fields: Partial<ModifierGroup>) => {
    const updated = [...modifierGroups];
    updated[index] = { ...updated[index], ...fields };
    onChange(updated);
  };

  const handleAddOption = (groupIndex: number) => {
    const group = modifierGroups[groupIndex];
    const newOption: ModifierOption = {
      id: `opt-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      modifierGroupId: group.id,
      name: '',
      price: 0,
      isAvailable: true,
      displayOrder: group.options.length,
    };
    handleUpdateGroup(groupIndex, {
      options: [...group.options, newOption],
    });
  };

  const handleUpdateOption = (groupIndex: number, optionIndex: number, fields: Partial<ModifierOption>) => {
    const group = modifierGroups[groupIndex];
    const updatedOptions = [...group.options];
    updatedOptions[optionIndex] = { ...updatedOptions[optionIndex], ...fields };
    handleUpdateGroup(groupIndex, { options: updatedOptions });
  };

  const handleRemoveOption = (groupIndex: number, optionIndex: number) => {
    const group = modifierGroups[groupIndex];
    const updatedOptions = group.options.filter((_, i) => i !== optionIndex);
    handleUpdateGroup(groupIndex, { options: updatedOptions });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white rounded-2xl border border-[#EAD8C0] shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#5B0F1B]" />
            <h4 className="text-sm font-bold text-[#3A0A0F]">Item Customizations & Add-ons</h4>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#FAF4F2] text-[#6B4F48] border border-[#EAD8C0]">
              {modifierGroups.length} {modifierGroups.length === 1 ? 'group' : 'groups'}
            </span>
          </div>
          <p className="text-xs text-[#6B4F48] mt-0.5">
            Create option groups for customers (e.g. Choose Crust, Portion Size, Extra Toppings, Spice Level).
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          leftIcon={<Plus className="w-3.5 h-3.5 text-[#5B0F1B]" />}
          onClick={handleAddGroup}
          className="text-xs font-bold border-[#EAD8C0] text-[#3A0A0F] hover:bg-[#FAF4F2] shrink-0"
        >
          Add Modifier Group
        </Button>
      </div>

      {modifierGroups.length === 0 ? (
        <div className="p-8 bg-[#FAF4F2]/50 rounded-2xl border-2 border-dashed border-[#EAD8C0] text-center space-y-2">
          <div className="w-10 h-10 rounded-full bg-[#FAF4F2] text-[#5B0F1B] border border-[#EAD8C0] flex items-center justify-center mx-auto">
            <Layers className="w-5 h-5 opacity-60" />
          </div>
          <h5 className="text-xs font-bold text-[#3A0A0F]">No Customizations or Add-ons</h5>
          <p className="text-xs text-[#6B4F48] max-w-md mx-auto">
            This dish has no modifier groups. Click "Add Modifier Group" above if you offer sizes, extras, or choices.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {modifierGroups.map((group, gIdx) => (
            <div
              key={group.id || gIdx}
              className="bg-white rounded-2xl border border-[#EAD8C0] p-4 sm:p-5 shadow-xs space-y-4"
            >
              {/* Group Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EAD8C0]/80">
                <div className="flex min-w-0 items-center gap-2 flex-1">
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#FAF4F2] text-[#5B0F1B] border border-[#EAD8C0] uppercase tracking-wider shrink-0">
                    Group #{gIdx + 1}
                  </span>
                  <input
                    type="text"
                    value={group.name}
                    onChange={(e) => handleUpdateGroup(gIdx, { name: e.target.value })}
                    placeholder="e.g. Choose Size, Add Extra Toppings..."
                    className="font-bold text-sm bg-[#FAF4F2]/50 hover:bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl px-3 py-1.5 min-w-24 flex-1 text-[#3A0A0F] focus:border-[#3A0A0F] focus:bg-white focus:ring-1 focus:ring-[#3A0A0F] focus:outline-none transition-all"
                  />
                </div>
                {([-1, 1] as const).map((offset) => {
                  const direction = offset === -1 ? 'up' : 'down';
                  const Icon = offset === -1 ? ArrowUp : ArrowDown;
                  return (
                    <button
                      key={direction}
                      type="button"
                      title={`Move ${group.name} ${direction}`}
                      aria-label={`Move ${group.name} ${direction}`}
                      disabled={gIdx + offset < 0 || gIdx + offset >= modifierGroups.length}
                      onClick={() => moveGroup(gIdx, offset)}
                      className="rounded-lg border border-[#EAD8C0] p-1.5 text-[#5B0F1B] enabled:hover:bg-[#FAF4F2] disabled:opacity-30"
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => handleRemoveGroup(gIdx)}
                  className="text-stone-400 hover:text-red-600 hover:bg-red-50 p-2 rounded-xl transition-colors cursor-pointer"
                  title="Delete this entire modifier group"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Group Configuration Rules */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-[#FAF4F2]/60 rounded-xl border border-[#EAD8C0]/80 text-xs">
                <Select
                  label="Selection Type"
                  value={group.selectionType}
                  onChange={(e) =>
                    handleUpdateGroup(gIdx, {
                      selectionType: e.target.value as SelectionType,
                    })
                  }
                  options={[
                    { value: SelectionType.SINGLE, label: 'Single Choice (Radio - pick exactly 1)' },
                    { value: SelectionType.MULTIPLE, label: 'Multiple Choices (Checkbox - pick any)' },
                  ]}
                />

                <div className="flex items-center gap-2 pt-6">
                  <input
                    type="checkbox"
                    id={`req-${gIdx}`}
                    checked={group.isRequired}
                    onChange={(e) => handleUpdateGroup(gIdx, { isRequired: e.target.checked })}
                    className="w-4 h-4 text-[#3A0A0F] rounded border-[#EAD8C0] focus:ring-[#5B0F1B] accent-[#5B0F1B] cursor-pointer"
                  />
                  <label htmlFor={`req-${gIdx}`} className="text-xs font-semibold text-[#3A0A0F] cursor-pointer select-none">
                    Mandatory Selection (Customer must choose)
                  </label>
                </div>

                {group.selectionType === SelectionType.MULTIPLE ? (
                  <Input
                    label="Max Selections (Limit)"
                    type="number"
                    min="1"
                    value={group.maxSelections || ''}
                    onChange={(e) =>
                      handleUpdateGroup(gIdx, {
                        maxSelections: parseInt(e.target.value, 10) || 1,
                      })
                    }
                    placeholder="e.g. 3"
                    helperText="Maximum options a customer can select"
                  />
                ) : (
                  <div className="flex items-center gap-1.5 text-xs text-[#6B4F48] pt-6">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Customer picks 1 option</span>
                  </div>
                )}
              </div>

              {/* Options in this group */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#3A0A0F] uppercase tracking-wider">
                    Options ({group.options.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAddOption(gIdx)}
                    className="text-xs font-bold text-[#5B0F1B] hover:text-[#3A0A0F] flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-[#FAF4F2] transition-colors cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>Add Option</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {group.options.map((opt, oIdx) => (
                    <div
                      key={opt.id || oIdx}
                      className="flex flex-wrap items-center gap-2 p-1.5 bg-[#FAF4F2]/30 hover:bg-[#FAF4F2]/70 rounded-xl transition-colors border border-[#EAD8C0]/50"
                    >
                      <span className="text-[11px] font-bold text-stone-400 w-5 text-center">
                        {oIdx + 1}
                      </span>
                      <input
                        type="text"
                        value={opt.name}
                        onChange={(e) => handleUpdateOption(gIdx, oIdx, { name: e.target.value })}
                        placeholder="Option Name (e.g. Extra Cheese, Large Size)"
                        className="text-xs bg-white border border-[#EAD8C0] rounded-lg px-3 py-1.5 min-w-24 flex-1 text-[#3A0A0F] focus:border-[#3A0A0F] focus:outline-none"
                      />
                      <div className="relative w-20 sm:w-24">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-stone-400">₹</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={opt.price}
                          onChange={(e) =>
                            handleUpdateOption(gIdx, oIdx, { price: parseFloat(e.target.value) || 0 })
                          }
                          placeholder="0.00"
                          title="Additional Price (₹)"
                          className="text-xs font-mono font-bold bg-white border border-[#EAD8C0] rounded-lg pl-6 pr-2 py-1.5 w-full text-[#3A0A0F] focus:border-[#3A0A0F] focus:outline-none"
                        />
                      </div>
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#3A0A0F]">
                        <input
                          type="checkbox"
                          checked={opt.isAvailable}
                          aria-label={`Available for ordering: ${opt.name || 'Option ' + (oIdx + 1)}`}
                          onChange={(e) => handleUpdateOption(gIdx, oIdx, { isAvailable: e.target.checked })}
                          className="accent-[#5B0F1B]"
                        />
                        {opt.isAvailable ? 'Available' : 'Unavailable'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleRemoveOption(gIdx, oIdx)}
                        className="text-stone-400 hover:text-red-500 hover:bg-red-50 p-1.5 rounded-lg transition-colors cursor-pointer"
                        title="Delete option"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default ModifierManagement;