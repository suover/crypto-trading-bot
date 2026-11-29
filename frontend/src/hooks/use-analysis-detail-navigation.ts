import { useLocation, useNavigate, useSearchParams } from 'react-router';
import type { DetailReference, Scope } from '@/types/analysis-api';

export function useAnalysisDetailNavigation(param: 'analysis' | 'recommendation') {
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const state = location.state as {
    analysisDetailFromApp?: boolean;
    analysisReference?: DetailReference;
  } | null;
  const id = params.get(param);

  function openDetail(id: string, scope?: Scope) {
    const next = new URLSearchParams(params);
    next.set(param, id);
    setParams(next, {
      state: { analysisDetailFromApp: true, analysisReference: scope && { id, scope } },
      preventScrollReset: true,
    });
  }

  function closeDetail() {
    if (state?.analysisDetailFromApp === true) {
      void navigate(-1);
      return;
    }
    // A pasted URL or new tab has no known in-app opener.
    const next = new URLSearchParams(params);
    next.delete(param);
    setParams(next, { replace: true, preventScrollReset: true });
  }

  return { id, reference: state?.analysisReference, openDetail, closeDetail };
}
