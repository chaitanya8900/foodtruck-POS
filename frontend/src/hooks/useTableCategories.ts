import { useQuery } from '@tanstack/react-query';
import tablesApi from '@/api/tables';
import useAuthStore from '@/store/auth';
import useSuperAdminStore from '@/store/superAdmin';

export function useTableCategories(enabled = true) {
  const user = useAuthStore(s => s.user);
  const branch = useSuperAdminStore(s => s.activeBranchId);
  return useQuery({
    queryKey: ['table-categories', user?.businessId, branch],
    queryFn: tablesApi.getCategories,
    enabled,
    staleTime: 0,
  });
}

export function groupTables<T extends {section_id?: string | null}>(rows: T[], categories: {id:string;name:string}[]) {
  const groups = new Map(categories.map(c => [c.id, { ...c, rows: [] as T[] }]));
  for (const row of rows) {
    const id = row.section_id ?? '';
    if (!groups.has(id)) groups.set(id, {id, name: id ? 'Other tables' : 'General', rows: []});
    groups.get(id)!.rows.push(row);
  }
  return [...groups.values()].filter(g => g.rows.length);
}
