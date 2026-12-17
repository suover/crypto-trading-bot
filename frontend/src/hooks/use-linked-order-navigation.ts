import { useLocation, useNavigate, useSearchParams } from 'react-router';

export function linkedOrderPath(orderId: string) {
  return `/portfolio?tab=orders&order=${encodeURIComponent(orderId)}`;
}

export function useLinkedOrderNavigation() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const linkedOrderId = params.get('tab') === 'orders' ? params.get('order') : null;

  function closeLinkedOrder() {
    if (
      state?.orderDetailFromAnalysis === true ||
      state?.orderDetailFromFifo === true ||
      state?.orderDetailFromOperations === true ||
      state?.orderDetailFromActivity === true
    ) {
      void navigate(-1);
      return;
    }
    const next = new URLSearchParams(params);
    next.delete('order');
    setParams(next, { replace: true, preventScrollReset: true });
  }

  return { linkedOrderId, closeLinkedOrder };
}
