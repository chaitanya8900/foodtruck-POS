import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import mobileOrdersApi from '@/api/mobile-orders';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import useAuthStore from '@/store/auth';

type Mode = 'prepaid' | 'postpaid';

export default function AutoPrintKotSwitch({ mode }: { mode: Mode }) {
  const user = useAuthStore(state => state.user);
  return user?.role === 'ADMIN' ? <KotPreference mode={mode} branch={user.businessId} /> : null;
}

function KotPreference({ mode, branch }: { mode: Mode; branch: string }) {
  const queryClient = useQueryClient();
  const kotSettingKey = [mode + '-kot-setting', branch];
  const kotSetting = useQuery({queryKey:kotSettingKey,queryFn:() => mobileOrdersApi.getKotSetting(mode)});
  const [requestedSetting, setRequestedSetting] = useState<boolean | null>(null);
  const saveKotSetting = useMutation({
    mutationFn:(enabled:boolean) => mobileOrdersApi.setKotSetting(mode, enabled),
    onSuccess:(enabled) => {
      queryClient.setQueryData(kotSettingKey,enabled);
      setRequestedSetting(null);
      toast.success(enabled ? 'Automatic QR KOT printing enabled' : 'Manual QR KOT printing enabled');
    },
    onError:() => toast.error('Could not save the KOT setting. Please try again.')
  });

  return (
    <>
      {kotSetting.isError ? (
        <button type="button" className="shrink-0 text-xs underline" onClick={() => kotSetting.refetch()}>
          Retry KOT setting
        </button>
      ) : (
        <button type="button" role="switch" aria-checked={kotSetting.data === true}
          disabled={kotSetting.data === undefined || saveKotSetting.isPending}
          onClick={() => setRequestedSetting(!kotSetting.data)}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[#3A0A0F] disabled:opacity-50">
          Auto-print KOT's
          <span aria-hidden="true" className={`relative h-3.5 w-6 rounded-full ${kotSetting.data ? 'bg-[#5B0F1B]' : 'bg-stone-400'}`}>
            <span className={`absolute left-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-white transition-transform ${kotSetting.data ? 'translate-x-2.5' : ''}`} />
          </span>
        </button>
      )}
      <Modal isOpen={requestedSetting !== null}
        onClose={() => { if (!saveKotSetting.isPending) setRequestedSetting(null); }}
        title={requestedSetting ? 'Turn on automatic KOT printing?' : 'Turn off automatic KOT printing?'}>
        <p>{requestedSetting
          ? 'Each new QR order will send its KOT to the kitchen automatically.'
          : 'Staff will need to press Print KOT for each new QR order.'}</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" disabled={saveKotSetting.isPending} onClick={() => setRequestedSetting(null)}>Cancel</Button>
          <Button isLoading={saveKotSetting.isPending}
            onClick={() => { if (requestedSetting !== null) saveKotSetting.mutate(requestedSetting); }}>
            {requestedSetting ? 'Turn on' : 'Turn off'}
          </Button>
        </div>
      </Modal>
    </>
  );
}
