import { memo, useEffect, useMemo } from 'react';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { ResearchStation } from '@/types/research';
import { RISK_LEVEL_COLORS } from '@/lib/constants';

// Rough South Africa bounding box: [[south, west], [north, east]]
const SA_BOUNDS: [[number, number], [number, number]] = [
  [-35.5, 16],
  [-21.5, 33.5],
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
  isSelected,
  onSelect,
}: {
  s: LocatedStation;
  isSelected: boolean;
  onSelect: (station: string) => void;
}) {
  const color = s.risk_level ? RISK_LEVEL_COLORS[s.risk_level] : '#5B6B85';
  return (
    <CircleMarker
      center={[s.latitude, s.longitude]}
      radius={isSelected ? 7 : 4}
      pathOptions={{
        color: isSelected ? '#1B2A4A' : color,
        weight: isSelected ? 2 : 1,
        fillColor: color,
        fillOpacity: 0.85,
      }}
      eventHandlers={{ click: () => onSelect(s.station) }}
    >
      <Tooltip direction="top" offset={[0, -4]} opacity={1}>
        <strong style={{ textTransform: 'capitalize' }}>{s.station}</strong>
        <br />
        {s.risk_level ?? 'Unclassified'} risk
      </Tooltip>
    </CircleMarker>
  );
});

export function StationRiskMap({
  stations,
  selectedStation,
  onSelectStation, // wrap in useCallback in the parent so memo works
}: {
  stations: ResearchStation[];
  selectedStation: string | null;
  onSelectStation: (station: string) => void;
}) {
  const located = useMemo(() => stations.filter(hasValidCoords), [stations]);
  const selected = located.find((s) => s.station === selectedStation) ?? null;
  const others = useMemo(
    () => located.filter((s) => s.station !== selectedStation),
    [located, selectedStation],
  );

  return (
    <MapContainer
      bounds={SA_BOUNDS}
      preferCanvas
      scrollWheelZoom
      style={{ height: '100%', width: '100%', background: '#EEF0EC' }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FlyToSelected lat={selected?.latitude} lng={selected?.longitude} />
      {others.map((s) => (
        <StationMarker key={s.station} s={s} isSelected={false} onSelect={onSelectStation} />
      ))}
      {selected && (
        <StationMarker key={`selected-${selected.station}`} s={selected} isSelected onSelect={onSelectStation} />
      )}
    </MapContainer>
  );
}