import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router';
import type { DetailReference, Scope } from '@/types/analysis-api';

export function useAnalysisDetailNavigation<List>(param: 'analysis' | 'recommendation') {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const [params, setParams] = useSearchParams();
  const state = location.state as {
    analysisDetailFromApp?: boolean;
    analysisReference?: DetailReference;
    analysisList?: { param: typeof param; value: List };
  } | null;
  const id = params.get(param);
  const analysisList = state?.analysisList?.param === param ? state.analysisList : undefined;
  const latestList = useRef<typeof analysisList>(undefined);

  useLayoutEffect(() => {
    // Back/Forward or a new entry restores its own list rather than reusing pending edits.
    if (navigationType !== 'REPLACE' || !analysisList) latestList.current = undefined;
  }, [analysisList, location.key, navigationType]);

  function currentList() {
    return latestList.current ?? analysisList;
  }

  function updateList(update: (current: List | undefined) => List) {
    // Consecutive edits can arrive before React Router commits a replace to the view.
    latestList.current = { param, value: update(currentList()?.value) };
    // Keep the list state on this history entry without adding a Back step for each filter change.
    const { pathname, search, hash } = location;
    void navigate(
      { pathname, search, hash },
      {
        replace: true,
        preventScrollReset: true,
        state: { ...state, analysisList: latestList.current },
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
        analysisList: currentList(),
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
    setParams(next, {
      replace: true,
      preventScrollReset: true,
      state: { analysisList: currentList() },
    });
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
