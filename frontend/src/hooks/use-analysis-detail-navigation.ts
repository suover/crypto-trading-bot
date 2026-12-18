import { useLocation, useNavigate, useSearchParams } from 'react-router';
import type { DetailReference, Scope } from '@/types/analysis-api';

export function useAnalysisDetailNavigation<List>(param: 'analysis' | 'recommendation') {
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const state = location.state as {
    analysisDetailFromApp?: boolean;
    analysisReference?: DetailReference;
    analysisList?: { param: typeof param; value: List };
  } | null;
  const id = params.get(param);
  const analysisList = state?.analysisList?.param === param ? state.analysisList : undefined;

  function updateList(value: List) {
    // Keep the list state on this history entry without adding a Back step for each filter change.
    const { pathname, search, hash } = location;
    void navigate(
      { pathname, search, hash },
      {
        replace: true,
        preventScrollReset: true,
        state: { ...state, analysisList: { param, value } },
      },
    );
  }

  function openDetail(id: string, scope?: Scope) {
    const next = new URLSearchParams(params);
    next.set(param, id);
    setParams(next, {
      state: {
        analysisDetailFromApp: true,
        analysisReference: scope && { id, scope },
        analysisList,
      },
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
    setParams(next, { replace: true, preventScrollReset: true, state: { analysisList } });
  }

  return {
    id,
    reference: state?.analysisReference,
    openDetail,
    closeDetail,
    list: analysisList?.value,
    updateList,
  };
}
