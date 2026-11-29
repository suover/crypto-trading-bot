import { useLocation, useNavigate } from 'react-router';
import type { Scope } from '@/types/overview-api';

// History stores identifiers only. Resolve financial data through the current session.
export function useOrderHistoryNavigation() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as {
    orderPage?: number;
    selectedOrderId?: string;
    orderScope?: Scope;
  } | null;
  const page = state?.orderPage ?? 0;
  const to = { pathname: location.pathname, search: location.search };
  return {
    page,
    selectedId: state?.selectedOrderId,
    selectedScope: state?.orderScope,
    setPage: (next: number) =>
      navigate(to, { replace: true, preventScrollReset: true, state: { orderPage: next } }),
    openOrder: (id: string, scope: Scope) =>
      navigate(to, {
        preventScrollReset: true,
        state: { orderPage: page, selectedOrderId: id, orderScope: scope },
      }),
    closeOrder: () => navigate(-1),
  };
}
