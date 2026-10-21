import { memo, useEffect, useMemo } from 'react';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { ResearchStation } from '@/types/research';
import { formatNumber, titleCase } from '@/lib/format';

// Rough South Africa bounding box: [[south, west], [north, east]]
const SA_BOUNDS: [[number, number], [number, number]] = [
  [-35.5, 16],
  [-21.5, 33.5],
];
// Tighter frame for the opening view, so the country fills the map.
const SA_VIEW: [[number, number], [number, number]] = [
  [-34.9, 17.5],
  [-22.2, 32.9],
];

type LocatedStation = ResearchStation & { latitude: number; longitude: number };

function hasValidCoords(s: ResearchStation): s is LocatedStation {
  const { latitude: lat, longitude: lng } = s;
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= SA_BOUNDS[0][0] &&
    lat <= SA_BOUNDS[1][0] &&
    lng >= SA_BOUNDS[0][1] &&
    lng <= SA_BOUNDS[1][1]
  );
}

// Area, not radius, tracks the forecast, so a station with four times the
// crime reads as four times the ink.
function radiusFor(count: number | null): number {
  return 1.75 + Math.sqrt(Math.max(0, count ?? 0)) / 11;
}

function FlyToSelected({ lat, lng }: { lat?: number; lng?: number }) {
  const map = useMap();
  useEffect(() => {
    if (lat == null || lng == null) return;
    map.flyTo([lat, lng], Math.max(map.getZoom(), 9), { duration: 0.6 });
  }, [map, lat, lng]);
  return null;
}

const StationMarker = memo(function StationMarker({
  s,
  color,
  detail,
  isSelected,
  onSelect,
}: {
  s: LocatedStation;
  color: string;
  detail: string;
  isSelected: boolean;
  onSelect: (station: string) => void;
}) {
  return (
    <CircleMarker
      center={[s.latitude, s.longitude]}
      radius={radiusFor(s.predicted_crime_count) + (isSelected ? 2 : 0)}
      pathOptions={{
        color: isSelected ? '#1C1F23' : '#FFFFFF',
        weight: isSelected ? 2 : 0.6,
        fillColor: color,
        fillOpacity: 0.82,
      }}
      eventHandlers={{ click: () => onSelect(s.station) }}
    >
      <Tooltip direction="top" offset={[0, -4]} opacity={1}>
        <strong>{titleCase(s.station)}</strong>
        <br />
        {formatNumber(s.predicted_crime_count)} forecast · {detail}
      </Tooltip>
    </CircleMarker>
  );
});

export function StationRiskMap({
  stations,
  selectedStation,
  onSelectStation, // wrap in useCallback in the parent so memo works
  colorFor,
  detailFor,
}: {
  stations: ResearchStation[];
  selectedStation: string | null;
  onSelectStation: (station: string) => void;
  colorFor: (s: ResearchStation) => string;
  detailFor: (s: ResearchStation) => string;
}) {
  // Biggest first, so small stations stay clickable on top of city clusters.
  const located = useMemo(
    () =>
      stations
        .filter(hasValidCoords)
        .sort((a, b) => (b.predicted_crime_count ?? 0) - (a.predicted_crime_count ?? 0)),
    [stations],
  );
  const selected = located.find((s) => s.station === selectedStation) ?? null;

  return (
    // Wheel zoom off: on a scrolling page it hijacks the scroll. +/- and pinch still zoom.
    <MapContainer bounds={SA_VIEW} preferCanvas scrollWheelZoom={false} zoomSnap={0.25} style={{ height: '100%', width: '100%', background: '#EDEBE6' }}>
      <TileLayer
        attribution="Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors"
        url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}"
        maxZoom={16}
      />
      <FlyToSelected lat={selected?.latitude} lng={selected?.longitude} />
      {located.map((s) =>
        s.station === selectedStation ? null : (
          <StationMarker key={s.station} s={s} color={colorFor(s)} detail={detailFor(s)} isSelected={false} onSelect={onSelectStation} />
        ),
      )}
      {selected && (
        <StationMarker
          key={`selected-${selected.station}`}
          s={selected}
          color={colorFor(selected)}
          detail={detailFor(selected)}
          isSelected
          onSelect={onSelectStation}
        />
      )}
    </MapContainer>
  );
}
