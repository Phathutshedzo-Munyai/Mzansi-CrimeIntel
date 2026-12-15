import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Feature, MultiPolygon } from 'geojson';
import type { ResearchStation } from '@/types/research';
import { formatNumber, titleCase } from '@/lib/format';
import { ErrorState, PanelSkeleton } from '@/components/ui/States';
import { SA_RINGS } from './saBoundary';

// MapLibre finds its worker relative to its own file, which bundling moves.
maplibregl.setWorkerUrl(workerUrl);

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const MAP_BACKGROUND = '#E9ECF0';

// Rough South Africa bounding box
const SA_BOUNDS = { south: -35.5, west: 16, north: -21.5, east: 33.5 };
// Tighter frame for the opening view, so the country fills the map.
const SA_VIEW: maplibregl.LngLatBoundsLike = [
  [17.5, -34.9],
  [32.9, -22.2],
];

// Covers everything around South Africa that the map can show at its widest.
// The mainland is a hole in the cover, and Lesotho (inside that hole) is covered again.
function outsideSa(): Feature<MultiPolygon> {
  const [mainland, lesotho] = SA_RINGS.map((ring) => ring.map(([lat, lng]) => [lng, lat]));
  const outer = [[-60, 35], [110, 35], [110, -80], [-60, -80], [-60, 35]];
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'MultiPolygon', coordinates: [[outer, mainland], [lesotho]] },
  };
}

type LocatedStation = ResearchStation & { latitude: number; longitude: number };

function hasValidCoords(s: ResearchStation): s is LocatedStation {
  const { latitude: lat, longitude: lng } = s;
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= SA_BOUNDS.south &&
    lat <= SA_BOUNDS.north &&
    lng >= SA_BOUNDS.west &&
    lng <= SA_BOUNDS.east
  );
}

// Area, not radius, tracks the forecast, so a station with four times the
// crime reads as four times the ink.
function radiusFor(count: number | null): number {
  return 1.75 + Math.sqrt(Math.max(0, count ?? 0)) / 11;
}

// Stops zooming out past the whole country. MapLibre keeps the whole viewport
// inside maxBounds, so they must match this container's shape or the country is cropped.
function lockToCountry(map: maplibregl.Map) {
  const camera = map.cameraForBounds(SA_VIEW);
  if (!camera?.center || camera.zoom === undefined) return;
  const { x, y } = maplibregl.MercatorCoordinate.fromLngLat(camera.center);
  const worldPixels = 512 * 2 ** camera.zoom;
  const halfWidth = (map.getContainer().clientWidth / worldPixels / 2) * 1.01;
  const halfHeight = (map.getContainer().clientHeight / worldPixels / 2) * 1.01;
  map.setMinZoom(camera.zoom);
  map.setMaxBounds([
    new maplibregl.MercatorCoordinate(x - halfWidth, y + halfHeight).toLngLat(),
    new maplibregl.MercatorCoordinate(x + halfWidth, y - halfHeight).toLngLat(),
  ]);
}

function tooltipContent(s: LocatedStation, detail: string): HTMLElement {
  const box = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = titleCase(s.station);
  box.append(name, document.createElement('br'), `${formatNumber(s.predicted_crime_count)} forecast · ${detail}`);
  return box;
}

export function StationRiskMap({
  stations,
  selectedStation,
  onSelectStation, // wrap in useCallback in the parent so memo works
  colorFor,
  detailFor,
  scope,
}: {
  scope?: string;
  stations: ResearchStation[];
  selectedStation: string | null;
  onSelectStation: (station: string) => void;
  colorFor: (s: ResearchStation) => string;
  detailFor: (s: ResearchStation) => string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Biggest first, so small stations stay clickable on top of city clusters.
  const located = useMemo(
    () =>
      stations
        .filter(hasValidCoords)
        .sort((a, b) => (b.predicted_crime_count ?? 0) - (a.predicted_crime_count ?? 0)),
    [stations],
  );
  const selected = located.find((s) => s.station === selectedStation) ?? null;

  // Read by the map's event handlers, which live longer than any one render.
  const latest = useRef({ located, detailFor, onSelectStation });
  latest.current = { located, detailFor, onSelectStation };

  useEffect(() => {
    const element = container.current;
    if (!element) return;

    let created: maplibregl.Map;
    try {
      created = new maplibregl.Map({
        container: element,
        style: MAP_STYLE,
        bounds: SA_VIEW,
        // Plain wheel zoom would hijack the page scroll. Ctrl+wheel, +/- and pinch still zoom.
        cooperativeGestures: true,
      });
    } catch {
      // Thrown when the browser has no WebGL.
      setFailed(true);
      return;
    }
    created.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
    created.dragRotate.disable();
    created.touchZoomRotate.disableRotation();

    let styleLoaded = false;
    // Later errors are single tiles, which the map copes with.
    created.on('error', () => {
      if (!styleLoaded) setFailed(true);
    });

    const observer = new ResizeObserver(() => {
      // Hidden while the error shows, and a zero-size map has no valid camera.
      if (element.clientWidth === 0 || element.clientHeight === 0) return;
      created.resize();
      lockToCountry(created);
    });
    observer.observe(element);

    const tooltip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8, className: 'map-tooltip' });

    // A moving map carries the marker out from under the pointer without a mouseleave.
    created.on('movestart', () => tooltip.remove());

    created.once('style.load', () => {
      styleLoaded = true;
      // Added last, so the cover hides neighbouring countries' labels as well.
      created.addSource('outside-sa', { type: 'geojson', data: outsideSa() });
      created.addLayer({ id: 'outside-sa', type: 'fill', source: 'outside-sa', paint: { 'fill-color': MAP_BACKGROUND } });
      created.addLayer({ id: 'outside-sa-edge', type: 'line', source: 'outside-sa', paint: { 'line-color': '#8A8F98', 'line-width': 1 } });
      created.addSource('stations', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      created.addLayer({
        id: 'stations',
        type: 'circle',
        source: 'stations',
        layout: { 'circle-sort-key': ['get', 'order'] },
        paint: {
          'circle-radius': ['get', 'radius'],
          'circle-color': ['get', 'color'],
          'circle-opacity': 0.82,
          'circle-stroke-color': ['get', 'strokeColor'],
          'circle-stroke-width': ['get', 'strokeWidth'],
        },
      });

      created.on('click', 'stations', (e) => {
        const station = e.features?.[0]?.properties.station;
        if (typeof station === 'string') latest.current.onSelectStation(station);
      });
      created.on('mousemove', 'stations', (e) => {
        const name = e.features?.[0]?.properties.station;
        const s = latest.current.located.find((candidate) => candidate.station === name);
        if (!s) return;
        created.getCanvas().style.cursor = 'pointer';
        tooltip
          .setLngLat([s.longitude, s.latitude])
          .setDOMContent(tooltipContent(s, latest.current.detailFor(s)))
          .addTo(created);
      });
      created.on('mouseleave', 'stations', () => {
        created.getCanvas().style.cursor = '';
        tooltip.remove();
      });

      setMap(created);
    });

    return () => {
      observer.disconnect();
      setMap(null);
      created.remove();
    };
  }, [attempt]);

  useEffect(() => {
    const source = map?.getSource<maplibregl.GeoJSONSource>('stations');
    if (!source) return;
    source.setData({
      type: 'FeatureCollection',
      features: located.map((s, rank) => {
        const isSelected = s.station === selectedStation;
        return {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [s.longitude, s.latitude] },
          properties: {
            station: s.station,
            order: isSelected ? located.length : rank,
            radius: radiusFor(s.predicted_crime_count) + (isSelected ? 2 : 0),
            color: colorFor(s),
            strokeColor: isSelected ? '#10203A' : '#FFFFFF',
            strokeWidth: isSelected ? 2 : 0.6,
          },
        };
      }),
    });
  }, [map, located, selectedStation, colorFor]);

  // Reframes the map when the province filter changes; undefined means the country.
  const firstScope = useRef(true);
  useEffect(() => {
    if (!map) return;
    if (firstScope.current) {
      firstScope.current = false;
      if (!scope) return;
    }
    if (scope && located.length > 0) {
      const bounds = new maplibregl.LngLatBounds();
      located.forEach((s) => bounds.extend([s.longitude, s.latitude]));
      map.fitBounds(bounds, { padding: 24, duration: 500 });
    } else if (!scope) {
      map.fitBounds(SA_VIEW, { duration: 500 });
    }
    // Only a change of scope should move the map, not a change of band filter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, map]);

  const selectedLat = selected?.latitude;
  const selectedLng = selected?.longitude;
  useEffect(() => {
    if (!map || selectedLat == null || selectedLng == null) return;
    map.flyTo({ center: [selectedLng, selectedLat], zoom: Math.max(map.getZoom(), 9), duration: 600 });
  }, [map, selectedLat, selectedLng]);

  return (
    <>
      {failed && (
        <ErrorState
          message="The map could not be loaded. Check your connection, then try again. All the figures and tables on this page still work."
          onRetry={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        />
      )}
      {!failed && !map && (
        <div className="map-loading">
          <PanelSkeleton height={560} label="Loading map" />
        </div>
      )}
      {/* Stays mounted through a failure, so the map is only ever removed by its effect. */}
      <div ref={container} style={{ height: '100%', width: '100%', display: failed ? 'none' : undefined }} />
    </>
  );
}
