import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

// The open station lives in the URL (?station=...), so a card can be linked
// to, survives a refresh, and the browser Back button closes it. `order` is
// the list the user is looking at, used for the card's Previous/Next.
export function useStationCard(order: string[]) {
  const [searchParams, setSearchParams] = useSearchParams();
  const selected = searchParams.get('station');

  const setStation = useCallback(
    (station: string | null, replace: boolean) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (station) next.set('station', station);
          else next.delete('station');
          return next;
        },
        { replace },
      ),
    [setSearchParams],
  );

  const open = useCallback((station: string) => setStation(station, selected !== null), [setStation, selected]);
  const close = useCallback(() => setStation(null, true), [setStation]);

  const index = selected ? order.indexOf(selected) : -1;
  const prevStation = index > 0 ? order[index - 1] : null;
  const nextStation = index >= 0 && index < order.length - 1 ? order[index + 1] : null;

  return {
    selected,
    open,
    cardProps: selected
      ? {
          station: selected,
          onClose: close,
          onPrev: prevStation ? () => setStation(prevStation, true) : undefined,
          onNext: nextStation ? () => setStation(nextStation, true) : undefined,
          position: index >= 0 ? `${(index + 1).toLocaleString()} of ${order.length.toLocaleString()}` : undefined,
        }
      : null,
  };
}
