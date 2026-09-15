import { CircleMarker, MapContainer, TileLayer, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { ResearchStation } from '@/types/research';
import { RISK_LEVEL_COLORS } from '@/lib/constants';

const SOUTH_AFRICA_CENTER: [number, number] = [-29.0, 24.5];
const DEFAULT_ZOOM = 5.4;

export function StationRiskMap({
  stations,
  selectedStation,
  onSelectStation,
}: {
  stations: ResearchStation[];
  selectedStation: string | null;
  onSelectStation: (station: string) => void;
}) {
  const located = stations.filter((s) => s.latitude != null && s.longitude != null);

  return (
    <MapContainer
      center={SOUTH_AFRICA_CENTER}
      zoom={DEFAULT_ZOOM}
      style={{ height: '100%', width: '100%', background: '#EEF0EC' }}
      scrollWheelZoom
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {located.map((s) => {
        const isSelected = s.station === selectedStation;
        const color = s.risk_level ? RISK_LEVEL_COLORS[s.risk_level] : '#5B6B85';
        return (
          <CircleMarker
            key={s.station}
            center={[s.latitude as number, s.longitude as number]}
            radius={isSelected ? 7 : 4}
            pathOptions={{
              color: isSelected ? '#1B2A4A' : color,
              weight: isSelected ? 2 : 1,
              fillColor: color,
              fillOpacity: 0.85,
            }}
            eventHandlers={{ click: () => onSelectStation(s.station) }}
          >
            <Tooltip direction="top" offset={[0, -4]} opacity={1}>
              <strong style={{ textTransform: 'capitalize' }}>{s.station}</strong>
              <br />
              {s.risk_level ?? 'Unclassified'} risk
            </Tooltip>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
