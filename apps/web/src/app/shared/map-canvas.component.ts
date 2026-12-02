import {
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  effect,
  input,
  output,
  viewChild,
} from '@angular/core';
import type { IssueSummary } from '@civicpulse/contracts';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';

const CITY_CENTER: [number, number] = [73.1812, 22.3072];

const MAP_STYLE = {
  version: 8 as const,
  sources: {
    basemap: {
      type: 'raster' as const,
      tiles: [
        'https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png',
        'https://b.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png',
        'https://c.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png',
      ],
      tileSize: 256,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>',
    },
  },
  layers: [
    {
      id: 'basemap',
      type: 'raster' as const,
      source: 'basemap',
      paint: { 'raster-saturation': -0.35, 'raster-contrast': 0.05 },
    },
  ],
};

@Component({
  selector: 'app-map',
  template: `
    <div class="map-shell">
      <div #canvas class="map-canvas"></div>
      <div class="map-credit">Vadodara · demonstration geography</div>
      @if (pickMode()) {
        <div class="map-pick-hint">Tap the map to place your report pin</div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
        min-height: 240px;
      }
      .map-shell {
        position: relative;
        height: 100%;
        min-height: inherit;
        overflow: hidden;
        border-radius: inherit;
        background: #e8eeec;
      }
      .map-canvas {
        position: absolute;
        inset: 0;
      }
      .map-credit {
        position: absolute;
        left: 12px;
        bottom: 12px;
        z-index: 2;
        padding: 4px 8px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.86);
        backdrop-filter: blur(8px);
        color: #475569;
        font-size: 10px;
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        pointer-events: none;
      }
      .map-pick-hint {
        position: absolute;
        top: 12px;
        left: 50%;
        z-index: 2;
        transform: translateX(-50%);
        padding: 7px 12px;
        border-radius: 999px;
        background: rgba(12, 59, 54, 0.92);
        color: #ecfdf5;
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
        pointer-events: none;
        box-shadow: 0 8px 24px rgba(8, 53, 48, 0.28);
      }
    `,
  ],
})
export class MapCanvasComponent implements OnDestroy {
  readonly issues = input<IssueSummary[]>([]);
  readonly center = input<[number, number]>(CITY_CENTER);
  readonly zoom = input<number>(12);
  readonly interactive = input<boolean>(true);
  readonly pickMode = input<boolean>(false);
  readonly pickedLocation = input<[number, number] | null>(null);
  readonly issueSelected = output<IssueSummary>();
  readonly locationPicked = output<[number, number]>();

  private readonly canvas = viewChild.required<ElementRef<HTMLDivElement>>('canvas');
  private map: MapLibreMap | null = null;
  private markers: Marker[] = [];
  private pickMarker: Marker | null = null;
  private lib: typeof import('maplibre-gl') | null = null;
  private ready = false;
  private destroyed = false;
  private lastPicked: [number, number] | null = null;

  constructor() {
    afterNextRender(() => {
      void this.init();
    });

    effect(() => {
      const list = this.issues();
      if (this.ready) this.renderMarkers(list);
    });

    effect(() => {
      const picked = this.pickedLocation();
      if (!this.ready || !picked) return;
      this.updatePickMarker(picked);
      const map = this.map;
      if (!map) return;
      const [lng, lat] = picked;
      const unchanged = this.lastPicked && this.lastPicked[0] === lng && this.lastPicked[1] === lat;
      this.lastPicked = picked;
      if (!unchanged) {
        map.easeTo({
          center: picked,
          zoom: Math.max(map.getZoom(), 14.2),
          duration: 450,
        });
      }
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.map?.remove();
    this.map = null;
  }

  private async init(): Promise<void> {
    if (this.destroyed || this.map) return;
    const imported = await import('maplibre-gl');
    if (this.destroyed) return;
    const maplibregl =
      (imported as unknown as { default?: typeof import('maplibre-gl') }).default ?? imported;
    this.lib = maplibregl;

    const map = new maplibregl.Map({
      container: this.canvas().nativeElement,
      style: MAP_STYLE,
      center: this.center(),
      zoom: this.zoom(),
      attributionControl: false,
      interactive: this.interactive(),
      dragRotate: false,
      pitchWithRotate: false,
      fadeDuration: 150,
    });
    this.map = map;

    if (this.interactive()) {
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    }
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

    map.on('click', (event) => {
      if (!this.pickMode()) return;
      const coordinates: [number, number] = [event.lngLat.lng, event.lngLat.lat];
      this.updatePickMarker(coordinates);
      this.locationPicked.emit(coordinates);
    });

    map.on('load', () => {
      if (this.destroyed) return;
      this.ready = true;
      this.renderMarkers(this.issues());
      this.fitToMarkers(this.issues());
      const picked = this.pickedLocation();
      if (picked) this.updatePickMarker(picked);
    });
  }

  private renderMarkers(issues: IssueSummary[]): void {
    const map = this.map;
    const maplibregl = this.lib;
    if (!map || !maplibregl) return;

    for (const marker of this.markers) marker.remove();
    this.markers = [];

    for (const issue of issues) {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = 'cp-map-pin';
      element.style.setProperty('--pin', issue.category.color);
      element.setAttribute('aria-label', `${issue.referenceCode}: ${issue.title}`);
      if (issue.priority === 'urgent') element.classList.add('is-urgent');
      if (issue.status === 'resolved_verified' || issue.status === 'closed') {
        element.classList.add('is-resolved');
      }

      const pulse = document.createElement('span');
      pulse.className = 'cp-map-pin-pulse';
      const core = document.createElement('span');
      core.className = 'cp-map-pin-core';
      element.append(pulse, core);

      element.addEventListener('click', (event) => {
        event.stopPropagation();
        if (this.interactive()) this.issueSelected.emit(issue);
      });

      const marker = new maplibregl.Marker({ element, anchor: 'center' })
        .setLngLat(issue.location.coordinates)
        .addTo(map);
      this.markers.push(marker);
    }
  }

  private updatePickMarker(coordinates: [number, number]): void {
    const map = this.map;
    const maplibregl = this.lib;
    if (!map || !maplibregl) return;

    if (!this.pickMarker) {
      const element = document.createElement('div');
      element.className = 'cp-pick-pin';
      element.innerHTML = '<span class="cp-pick-pin-core"></span><span class="cp-pick-pin-shadow"></span>';
      this.pickMarker = new maplibregl.Marker({ element, anchor: 'bottom' }).setLngLat(coordinates).addTo(map);
    } else {
      this.pickMarker.setLngLat(coordinates);
    }
  }

  private fitToMarkers(issues: IssueSummary[]): void {
    const map = this.map;
    const maplibregl = this.lib;
    if (!map || !maplibregl || issues.length === 0) return;

    if (issues.length === 1) {
      map.easeTo({ center: issues[0]!.location.coordinates, zoom: 14.2, duration: 0 });
      return;
    }

    const bounds = new maplibregl.LngLatBounds();
    for (const issue of issues) bounds.extend(issue.location.coordinates);
    map.fitBounds(bounds, { padding: 72, maxZoom: 13.8, duration: 0 });
  }
}
