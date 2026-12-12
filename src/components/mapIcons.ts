import L from 'leaflet';
import type {DeliveryStatus} from '../types.ts';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function createBlueRockTruckIcon(label?: string): L.DivIcon {
  const safeLabel = label ? escapeHtml(label) : 'Blue Rock';
  return L.divIcon({
    className: 'bluerock-truck-marker',
    iconSize: [84, 68],
    iconAnchor: [42, 44],
    popupAnchor: [0, -40],
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
        <svg width="72" height="50" viewBox="0 0 84 58" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 5px rgba(15,23,42,0.34));">
          <!-- Sombra -->
          <ellipse cx="42" cy="53" rx="31" ry="3.2" fill="rgba(15,23,42,0.2)"/>
          <!-- Caja compacta blanca redondeada -->
          <rect x="6" y="6" width="44" height="36" rx="7.5" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.2"/>
          <!-- Brillo kawaii arriba de la caja -->
          <path d="M12.5 10.5H43.5" stroke="#E0F2FE" stroke-width="2.4" stroke-linecap="round"/>
          <!-- Logo circular Blue Rock en la caja blanca -->
          <circle cx="28" cy="24" r="12.5" fill="#0B3B91" stroke="#FACC15" stroke-width="2.2"/>
          <circle cx="28" cy="24" r="9.8" fill="none" stroke="#FACC15" stroke-width="0.9"/>
          <text x="28" y="23.1" text-anchor="middle" fill="#FACC15" font-family="Outfit, system-ui, sans-serif" font-size="6.1" font-weight="800" letter-spacing="0.25">BLUE</text>
          <text x="28" y="29.4" text-anchor="middle" fill="#FACC15" font-family="Outfit, system-ui, sans-serif" font-size="6.1" font-weight="800" letter-spacing="0.25">ROCK</text>
          <!-- Cabina blanca compacta kawaii -->
          <path d="M49 15H63.5C69.8 15 74.5 19.7 74.5 26V39C74.5 40.7 73.2 42 71.5 42H49V15Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.2"/>
          <!-- Parabrisas con brillo -->
          <path d="M53.5 18.8H62.8C66.6 18.8 69.6 21.5 70 25.2V27.5H53.5V18.8Z" fill="#BAE6FD" stroke="#0F172A" stroke-width="1.5"/>
          <path d="M55.8 21.5H59.2" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round"/>
          <!-- Franja azul y farito -->
          <rect x="51.5" y="31.5" width="14.5" height="3.5" rx="1.7" fill="#0284C7"/>
          <circle cx="71" cy="34" r="2.4" fill="#FACC15" stroke="#0F172A" stroke-width="1"/>
          <!-- Llantitas gorditas kawaii (sin carita) -->
          <circle cx="21" cy="44" r="6.6" fill="#0F172A" stroke="#FFFFFF" stroke-width="1.9"/>
          <circle cx="21" cy="44" r="2.5" fill="#CBD5E1"/>
          <circle cx="62" cy="44" r="6.6" fill="#0F172A" stroke="#FFFFFF" stroke-width="1.9"/>
          <circle cx="62" cy="44" r="2.5" fill="#CBD5E1"/>
        </svg>
        <span style="margin-top:-2px;background:#0F172A;color:#FFFFFF;border:1.5px solid #FACC15;border-radius:6px;padding:1px 6px;font-family:'Plus Jakarta Sans',system-ui,sans-serif;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 4px rgba(0,0,0,0.25);">
          ${safeLabel}
        </span>
      </div>
    `,
  });
}

export function createDepotIcon(): L.DivIcon {
  return L.divIcon({
    className: 'bluerock-depot-marker',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
    html: `
      <div style="width:36px;height:36px;border-radius:11px;background:#0B1F3A;border:2.5px solid #FACC15;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(15,23,42,0.35);">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M12 2.5C12 2.5 6 9.8 6 14.5C6 17.8137 8.68629 20.5 12 20.5C15.3137 20.5 18 17.8137 18 14.5C18 9.8 12 2.5 12 2.5Z" fill="#38BDF8"/>
        </svg>
      </div>
    `,
  });
}

function buildKawaiiGarrafonSvg(opts: {
  width: number;
  height: number;
  bodyFill: string;
  bodyStroke: string;
  capFill: string;
  selectedGlow?: boolean;
}): string {
  const {width, height, bodyFill, bodyStroke, capFill, selectedGlow} = opts;
  const shadow = selectedGlow
    ? 'drop-shadow(0 0 5px #FACC15) drop-shadow(0 3px 5px rgba(15,23,42,0.35))'
    : 'drop-shadow(0 2px 5px rgba(15,23,42,0.32))';

  return `
    <svg width="${width}" height="${height}" viewBox="0 0 48 58" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:${shadow};">
      <!-- Tapita del garrafón -->
      <rect x="17" y="2" width="14" height="6.5" rx="2.2" fill="${capFill}" stroke="#0F172A" stroke-width="1.8"/>
      <rect x="15" y="7.8" width="18" height="3" rx="1.4" fill="#E0F2FE" stroke="#0F172A" stroke-width="1.4"/>
      <!-- Cuerpo gordito kawaii sin carita -->
      <path d="M15.8 11C12 13 8 17 8 23V47.5C8 51.2 11 54.2 14.7 54.2H33.3C37 54.2 40 51.2 40 47.5V23C40 17 36 13 32.2 11H15.8Z" fill="${bodyFill}" stroke="${bodyStroke}" stroke-width="2.2"/>
      <!-- Costillas suaves de garrafón -->
      <path d="M9.8 43.5H38.2" stroke="#BAE6FD" stroke-opacity="0.6" stroke-width="1.5"/>
      <path d="M9.8 48.5H38.2" stroke="#BAE6FD" stroke-opacity="0.6" stroke-width="1.5"/>
      <!-- Brillo kawaii en el hombro -->
      <path d="M12.2 19.5C12.2 17 13.8 15.3 15.8 14.3" stroke="#FFFFFF" stroke-width="2.3" stroke-linecap="round"/>
      <path d="M9.8 22.8H38.2" stroke="#BAE6FD" stroke-opacity="0.55" stroke-width="1.4"/>
      <!-- Etiqueta envolvente Blue Rock -->
      <rect x="9" y="24.5" width="30" height="16.8" rx="1.6" fill="#0284C7" stroke="#0F172A" stroke-width="1.1"/>
      <rect x="9" y="24.5" width="4.5" height="16.8" fill="#0B1F3A" fill-opacity="0.5"/>
      <rect x="34.5" y="24.5" width="4.5" height="16.8" fill="#0B1F3A" fill-opacity="0.5"/>
      <!-- Logo circular Blue Rock en el centro de la etiqueta -->
      <circle cx="24" cy="32.9" r="8.1" fill="#0B3B91" stroke="#FACC15" stroke-width="1.6"/>
      <circle cx="24" cy="32.9" r="6.3" fill="none" stroke="#FACC15" stroke-width="0.65"/>
      <text x="24" y="32.2" text-anchor="middle" fill="#FACC15" font-family="Outfit, system-ui, sans-serif" font-size="4.1" font-weight="800" letter-spacing="0.2">BLUE</text>
      <text x="24" y="36.6" text-anchor="middle" fill="#FACC15" font-family="Outfit, system-ui, sans-serif" font-size="4.1" font-weight="800" letter-spacing="0.2">ROCK</text>
    </svg>
  `;
}

export function createStopIcon(
  stopNumber: number,
  status: DeliveryStatus,
  isSelected: boolean,
): L.DivIcon {
  const badgeBg =
    status === 'entregado'
      ? '#16A34A'
      : status === 'no_entregado'
        ? '#D97706'
        : status === 'no_necesita'
          ? '#64748B'
          : '#DC2626';

  const bodyFill =
    status === 'entregado'
      ? '#22C55E'
      : status === 'no_entregado'
        ? '#F59E0B'
        : status === 'no_necesita'
          ? '#94A3B8'
          : '#EF4444';

  const bodyStroke = isSelected ? '#FACC15' : '#0F172A';
  const capFill =
    status === 'entregado'
      ? '#15803D'
      : status === 'no_entregado'
        ? '#B45309'
        : status === 'no_necesita'
          ? '#475569'
          : '#B91C1C';
  const label =
    status === 'entregado' ? '✓' : status === 'no_entregado' ? '!' : String(stopNumber);
  const w = isSelected ? 46 : 40;
  const h = isSelected ? 55 : 48;

  return L.divIcon({
    className: 'bluerock-stop-marker',
    iconSize: [w + 8, h + 4],
    iconAnchor: [(w + 8) / 2, h],
    popupAnchor: [0, -(h - 4)],
    html: `
      <div style="position:relative;width:${w + 8}px;height:${h + 4}px;display:flex;align-items:flex-end;justify-content:center;">
        ${buildKawaiiGarrafonSvg({
          width: w,
          height: h,
          bodyFill,
          bodyStroke,
          capFill,
          selectedGlow: isSelected,
        })}
        <span style="position:absolute;top:0;right:0;min-width:19px;height:19px;padding:0 4px;border-radius:9999px;background:${badgeBg};border:2px solid #FFFFFF;color:#FFFFFF;font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 4px rgba(15,23,42,0.3);">
          ${label}
        </span>
      </div>
    `,
  });
}

export function createClientPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'bluerock-client-pin',
    iconSize: [46, 55],
    iconAnchor: [23, 52],
    popupAnchor: [0, -48],
    html: buildKawaiiGarrafonSvg({
      width: 46,
      height: 55,
      bodyFill: '#38BDF8',
      bodyStroke: '#0F172A',
      capFill: '#1D4ED8',
      selectedGlow: false,
    }),
  });
}
