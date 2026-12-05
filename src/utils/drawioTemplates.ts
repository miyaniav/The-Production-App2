import { DrawioDiagramCategory, MeetingDiagramData } from '../types';

export interface DrawioTemplate {
  id: string;
  name: string;
  category: DrawioDiagramCategory;
  description: string;
  xml: string;
}

export function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapMxGraphCells(cellsXml: string, diagramName = 'AV Production Diagram'): string {
  const safeName = escapeXml(diagramName);
  return `<mxfile host="app.diagrams.net" modified="${new Date().toISOString()}" agent="InTheWindAV" version="24.7.17" type="embed">
  <diagram id="av-diagram-1" name="${safeName}">
    <mxGraphModel dx="1100" dy="750" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1100" pageHeight="850" math="0" shadow="0">
      <root>
        <mxCell id="0" />
        <mxCell id="1" parent="0" />
${cellsXml}
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>`;
}

/**
 * Converts existing MeetingDiagramData (legacy elements + room dimensions)
 * into a fully editable Draw.io XML diagram.
 */
export function convertLegacyElementsToDrawioXml(
  diagramData?: MeetingDiagramData,
  eventName = 'Event Stage Plot',
  venueName = 'Ballroom'
): string {
  if (diagramData?.drawioXml && diagramData.drawioXml.includes('<mxfile')) {
    return diagramData.drawioXml;
  }

  const len = diagramData?.roomDimensions?.lengthFt || 90;
  const wid = diagramData?.roomDimensions?.widthFt || 60;
  const trim = diagramData?.roomDimensions?.ceilingHeightFt || 22;
  const roomTitle = `${venueName} — ${len}ft × ${wid}ft · Trim Height: ${trim}ft`;

  const roomFrameCell = `        <mxCell id="room-boundary" value="${escapeXml(roomTitle)}" style="rounded=1;whiteSpace=wrap;html=1;dashed=1;dashPattern=8 8;fillColor=#0f172a;strokeColor=#475569;strokeWidth=2;fontColor=#94a3b8;verticalAlign=top;align=left;spacingLeft=14;spacingTop=10;fontSize=12;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="60" y="40" width="940" height="620" as="geometry" />
        </mxCell>`;

  const elementCells = (diagramData?.elements || []).map((el, idx) => {
    const id = escapeXml(el.id || `el-${idx}`);
    const hexColor = el.color || '#3b82f6';
    const labelText = el.notes ? `${el.label}\n(${el.notes})` : el.label;
    const isRound = el.type === 'round_table';
    const shapeStyle = isRound ? 'ellipse;' : 'rounded=1;';
    const rotationStyle = el.rotation ? `rotation=${el.rotation};` : '';

    // Scale coordinates cleanly inside the 940x620 room frame
    const x = Math.round(90 + el.x * 1.18);
    const y = Math.round(90 + el.y * 1.15);
    const w = Math.max(24, Math.round(el.width * 1.18));
    const h = Math.max(20, Math.round(el.height * 1.15));

    return `        <mxCell id="${id}" value="${escapeXml(labelText)}" style="${shapeStyle}whiteSpace=wrap;html=1;fillColor=${hexColor};strokeColor=#ffffff;strokeWidth=1.5;fontColor=#ffffff;fontSize=11;fontStyle=1;${rotationStyle}" vertex="1" parent="1">
          <mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry" />
        </mxCell>`;
  });

  if (elementCells.length === 0) {
    return DRAWIO_AV_TEMPLATES[0].xml;
  }

  return wrapMxGraphCells([roomFrameCell, ...elementCells].join('\n'), eventName);
}

export const DRAWIO_AV_TEMPLATES: DrawioTemplate[] = [
  {
    id: 'tpl-stage-plot',
    name: 'Keynote Stage Plot & IMAG Projection',
    category: 'Stage Plot',
    description: 'General session ballroom layout with 32x16ft stage, center LED wall, dual IMAG screens, Kara II line arrays, FOH booth, and audience seating.',
    xml: wrapMxGraphCells(
      `        <mxCell id="room-box" value="Grand Ballroom — 90ft × 60ft · Trim: 22ft" style="rounded=1;whiteSpace=wrap;html=1;dashed=1;dashPattern=8 8;fillColor=#0f172a;strokeColor=#475569;strokeWidth=2;fontColor=#94a3b8;verticalAlign=top;align=left;spacingLeft=14;spacingTop=10;fontSize=12;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="60" y="30" width="960" height="680" as="geometry" />
        </mxCell>
        <mxCell id="stage-deck" value="Main Stage Deck (32ft × 16ft · 36&quot; High + Skirting)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#1e3a8a;strokeColor=#60a5fa;strokeWidth=2;fontColor=#ffffff;fontSize=12;fontStyle=1;verticalAlign=bottom;spacingBottom=10;" vertex="1" parent="1">
          <mxGeometry x="300" y="90" width="480" height="140" as="geometry" />
        </mxCell>
        <mxCell id="led-wall" value="Center 24ft × 10ft Absen 2.6mm LED Wall" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#ca8a04;strokeColor=#fde047;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="350" y="100" width="380" height="28" as="geometry" />
        </mxCell>
        <mxCell id="imag-l" value="IMAG Screen L&#xa;(12ft × 6.75ft)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#d97706;strokeColor=#fcd34d;strokeWidth=2;fontColor=#ffffff;fontSize=10;fontStyle=1;rotation=-15;" vertex="1" parent="1">
          <mxGeometry x="130" y="110" width="120" height="24" as="geometry" />
        </mxCell>
        <mxCell id="imag-r" value="IMAG Screen R&#xa;(12ft × 6.75ft)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#d97706;strokeColor=#fcd34d;strokeWidth=2;fontColor=#ffffff;fontSize=10;fontStyle=1;rotation=15;" vertex="1" parent="1">
          <mxGeometry x="830" y="110" width="120" height="24" as="geometry" />
        </mxCell>
        <mxCell id="pa-l" value="Kara II PA&#xa;Left" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#047857;strokeColor=#34d399;strokeWidth=2;fontColor=#ffffff;fontSize=10;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="255" y="125" width="40" height="65" as="geometry" />
        </mxCell>
        <mxCell id="pa-r" value="Kara II PA&#xa;Right" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#047857;strokeColor=#34d399;strokeWidth=2;fontColor=#ffffff;fontSize=10;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="785" y="125" width="40" height="65" as="geometry" />
        </mxCell>
        <mxCell id="podium" value="Lectern&#xa;(2x MX418)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#0e7490;strokeColor=#22d3ee;strokeWidth=2;fontColor=#ffffff;fontSize=10;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="505" y="160" width="70" height="44" as="geometry" />
        </mxCell>
        <mxCell id="dsm" value="Downstage Confidence Monitors (55&quot; 4K)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#334155;strokeColor=#94a3b8;fontColor=#e2e8f0;fontSize=10;" vertex="1" parent="1">
          <mxGeometry x="430" y="245" width="220" height="22" as="geometry" />
        </mxCell>
        <mxCell id="audience-l" value="Audience Seating Block A&#xa;(150 Chairs)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#1e293b;strokeColor=#64748b;fontColor=#cbd5e1;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="200" y="300" width="270" height="210" as="geometry" />
        </mxCell>
        <mxCell id="audience-r" value="Audience Seating Block B&#xa;(150 Chairs)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#1e293b;strokeColor=#64748b;fontColor=#cbd5e1;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="610" y="300" width="270" height="210" as="geometry" />
        </mxCell>
        <mxCell id="cam-center" value="4K PTZ&#xa;Center Cam" style="ellipse;whiteSpace=wrap;html=1;fillColor=#be185d;strokeColor=#f472b6;strokeWidth=2;fontColor=#ffffff;fontSize=10;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="505" y="510" width="70" height="50" as="geometry" />
        </mxCell>
        <mxCell id="foh-booth" value="FOH Audio / Video / Lighting Control Island (Yamaha CL5 · ATEM 2 M/E · QuickQ)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#5b21b6;strokeColor=#a78bfa;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="340" y="590" width="400" height="70" as="geometry" />
        </mxCell>
        <mxCell id="pwr-drop" value="100A 3-Ph&#xa;Distro" style="rhombus;whiteSpace=wrap;html=1;fillColor=#991b1b;strokeColor=#f87171;strokeWidth=2;fontColor=#ffffff;fontSize=10;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="90" y="590" width="80" height="70" as="geometry" />
        </mxCell>`,
      'Keynote Stage Plot'
    ),
  },
  {
    id: 'tpl-dante-audio',
    name: 'Dante Audio Network & Signal Flow',
    category: 'Audio Signal Flow',
    description: 'End-to-end audio schematic showing RF mics, Rio3224-D2 stage box, redundant Cisco Dante switches, Yamaha CL5 FOH, and L-Acoustics LA12X amps.',
    xml: wrapMxGraphCells(
      `        <mxCell id="mics-wls" value="Shure Axient Digital Quad RX&#xa;(4x Handheld / Lavs)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#0f766e;strokeColor=#2dd4bf;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="60" y="100" width="200" height="70" as="geometry" />
        </mxCell>
        <mxCell id="mics-podium" value="Stage Inputs&#xa;2x MX418 Podium + Stereo PC DI" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#0f766e;strokeColor=#2dd4bf;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="60" y="230" width="200" height="70" as="geometry" />
        </mxCell>
        <mxCell id="rio-box" value="Yamaha Rio3224-D2&#xa;Stage I/O Box (32-In / 16-Out)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#1d4ed8;strokeColor=#60a5fa;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="340" y="160" width="200" height="80" as="geometry" />
        </mxCell>
        <mxCell id="dante-pri" value="Dante Primary Switch&#xa;(Cisco SG350-28)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#7c3aed;strokeColor=#c4b5fd;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="340" y="320" width="200" height="60" as="geometry" />
        </mxCell>
        <mxCell id="dante-sec" value="Dante Secondary Switch&#xa;(Redundant VLAN)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#6d28d9;strokeColor=#a78bfa;strokeWidth=2;dashed=1;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="340" y="420" width="200" height="60" as="geometry" />
        </mxCell>
        <mxCell id="cl5" value="Yamaha CL5 FOH Console&#xa;72-Ch Digital Mixer" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#b45309;strokeColor=#fbbf24;strokeWidth=2;fontColor=#ffffff;fontSize=12;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="630" y="340" width="210" height="90" as="geometry" />
        </mxCell>
        <mxCell id="la12x" value="L-Acoustics LA12X&#xa;Amplified Controllers (Main L/R + Subs)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#047857;strokeColor=#34d399;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="630" y="160" width="210" height="80" as="geometry" />
        </mxCell>
        <mxCell id="pa-out" value="Kara II Main Line Arrays + SB18 Subs" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#1e293b;strokeColor=#34d399;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="910" y="165" width="140" height="70" as="geometry" />
        </mxCell>
        <mxCell id="e1" value="Dante" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#38bdf8;strokeWidth=2;fontColor=#38bdf8;" edge="1" parent="1" source="mics-wls" target="rio-box">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="e2" value="XLR" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#34d399;strokeWidth=2;fontColor=#34d399;" edge="1" parent="1" source="mics-podium" target="rio-box">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="e3" value="Cat6A Pri" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#a78bfa;strokeWidth=2;fontColor=#c4b5fd;" edge="1" parent="1" source="rio-box" target="dante-pri">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="e4" value="Dante Pri" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#a78bfa;strokeWidth=2;fontColor=#c4b5fd;" edge="1" parent="1" source="dante-pri" target="cl5">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="e5" value="Redundant Sec" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#a78bfa;strokeWidth=2;dashed=1;fontColor=#a78bfa;" edge="1" parent="1" source="dante-sec" target="cl5">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="e6" value="AES / Dante Out" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#fbbf24;strokeWidth=2;fontColor=#fbbf24;" edge="1" parent="1" source="cl5" target="la12x">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="e7" value="NL4 SpeakON" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#34d399;strokeWidth=2;fontColor=#34d399;" edge="1" parent="1" source="la12x" target="pa-out">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>`,
      'Dante Audio Signal Flow'
    ),
  },
  {
    id: 'tpl-video-routing',
    name: 'Multi-Cam ATEM & LED Video Routing',
    category: 'Video / LED Routing',
    description: 'Broadcast and IMAG signal topology: cameras, presentation laptops, vMix graphics, ATEM 2 M/E Constellation, Barco E2, LED wall, and livestream encoder.',
    xml: wrapMxGraphCells(
      `        <mxCell id="cam1" value="4K PTZ Cam 1 (Stage L)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#be185d;strokeColor=#f472b6;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="60" y="80" width="180" height="50" as="geometry" />
        </mxCell>
        <mxCell id="cam2" value="4K Manual Cam 2 (Center)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#be185d;strokeColor=#f472b6;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="60" y="150" width="180" height="50" as="geometry" />
        </mxCell>
        <mxCell id="gfx-main" value="Keynote Main + Backup Laptops&#xa;(HDMI -> Decimator MD-HX)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#0369a1;strokeColor=#38bdf8;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="60" y="230" width="180" height="60" as="geometry" />
        </mxCell>
        <mxCell id="vmix" value="vMix Graphics Workstation&#xa;(Lower Thirds / Stingers)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#0369a1;strokeColor=#38bdf8;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="60" y="320" width="180" height="60" as="geometry" />
        </mxCell>
        <mxCell id="atem" value="Blackmagic ATEM 2 M/E&#xa;Constellation HD Switcher" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#4338ca;strokeColor=#818cf8;strokeWidth=2;fontColor=#ffffff;fontSize=12;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="340" y="170" width="220" height="110" as="geometry" />
        </mxCell>
        <mxCell id="led-proc" value="Novastar MCTRL4K&#xa;LED Wall Processor" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#b45309;strokeColor=#fbbf24;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="660" y="80" width="200" height="65" as="geometry" />
        </mxCell>
        <mxCell id="proj" value="Dual 9k Laser Projectors&#xa;(IMAG Left / Right)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#b45309;strokeColor=#fbbf24;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="660" y="180" width="200" height="65" as="geometry" />
        </mxCell>
        <mxCell id="rec-stream" value="HyperDeck Studio HD Plus&#xa;+ Teradek Prism Encoder" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#047857;strokeColor=#34d399;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="660" y="290" width="200" height="70" as="geometry" />
        </mxCell>
        <mxCell id="v1" value="12G-SDI" style="edgeStyle=orthogonalEdgeStyle;html=1;strokeColor=#f472b6;strokeWidth=2;fontColor=#f472b6;" edge="1" parent="1" source="cam1" target="atem">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="v2" value="12G-SDI" style="edgeStyle=orthogonalEdgeStyle;html=1;strokeColor=#f472b6;strokeWidth=2;fontColor=#f472b6;" edge="1" parent="1" source="cam2" target="atem">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="v3" value="1080p60 SDI" style="edgeStyle=orthogonalEdgeStyle;html=1;strokeColor=#38bdf8;strokeWidth=2;fontColor=#38bdf8;" edge="1" parent="1" source="gfx-main" target="atem">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="v4" value="Fill + Key" style="edgeStyle=orthogonalEdgeStyle;html=1;strokeColor=#38bdf8;strokeWidth=2;fontColor=#38bdf8;" edge="1" parent="1" source="vmix" target="atem">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="v5" value="PGM Out 1" style="edgeStyle=orthogonalEdgeStyle;html=1;strokeColor=#fbbf24;strokeWidth=2;fontColor=#fbbf24;" edge="1" parent="1" source="atem" target="led-proc">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="v6" value="AUX 1/2" style="edgeStyle=orthogonalEdgeStyle;html=1;strokeColor=#fbbf24;strokeWidth=2;fontColor=#fbbf24;" edge="1" parent="1" source="atem" target="proj">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="v7" value="PGM + Clean" style="edgeStyle=orthogonalEdgeStyle;html=1;strokeColor=#34d399;strokeWidth=2;fontColor=#34d399;" edge="1" parent="1" source="atem" target="rec-stream">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>`,
      'Video Routing Schematic'
    ),
  },
  {
    id: 'tpl-power-rigging',
    name: '3-Phase 100A Power Distro & Rigging',
    category: 'Power & Rigging',
    description: 'Venue shore power tie-in to Motion Labs distro rack, L21-30 feeders, Socapex lighting drops, and 1-ton CM Lodestar hoist load plan.',
    xml: wrapMxGraphCells(
      `        <mxCell id="shore-pwr" value="Venue 100A 3-Phase Camlock Tie-In&#xa;(120/208V Wye · Certified Electrician)" style="rhombus;whiteSpace=wrap;html=1;fillColor=#991b1b;strokeColor=#f87171;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="60" y="180" width="180" height="120" as="geometry" />
        </mxCell>
        <mxCell id="distro" value="Motion Labs 100A 3-Phase Distro Rack&#xa;(GFCI Breakers · L21-30 &amp; Edison 20A)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#b91c1c;strokeColor=#fca5a5;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="320" y="195" width="220" height="90" as="geometry" />
        </mxCell>
        <mxCell id="leg-audio" value="Audio Rack Dedicated&#xa;2x 20A Isolated Circuits" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#047857;strokeColor=#34d399;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="640" y="80" width="220" height="65" as="geometry" />
        </mxCell>
        <mxCell id="leg-led" value="LED Wall &amp; Projectors&#xa;L21-30 3-Phase Feeder" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#b45309;strokeColor=#fbbf24;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="640" y="190" width="220" height="65" as="geometry" />
        </mxCell>
        <mxCell id="leg-truss" value="Overhead Truss &amp; Motors&#xa;4x CM Lodestar 1-Ton + Socapex" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#6d28d9;strokeColor=#c4b5fd;strokeWidth=2;fontColor=#ffffff;fontSize=11;fontStyle=1;" vertex="1" parent="1">
          <mxGeometry x="640" y="300" width="220" height="65" as="geometry" />
        </mxCell>
        <mxCell id="p1" value="Camlock 4/0" style="edgeStyle=orthogonalEdgeStyle;html=1;strokeColor=#f87171;strokeWidth=3;fontColor=#fca5a5;" edge="1" parent="1" source="shore-pwr" target="distro">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="p2" value="Quad Box" style="edgeStyle=orthogonalEdgeStyle;html=1;strokeColor=#34d399;strokeWidth=2;fontColor=#34d399;" edge="1" parent="1" source="distro" target="leg-audio">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="p3" value="L21-30R" style="edgeStyle=orthogonalEdgeStyle;html=1;strokeColor=#fbbf24;strokeWidth=2;fontColor=#fbbf24;" edge="1" parent="1" source="distro" target="leg-led">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="p4" value="7-Pin Motor + Soca" style="edgeStyle=orthogonalEdgeStyle;html=1;strokeColor=#c4b5fd;strokeWidth=2;fontColor=#c4b5fd;" edge="1" parent="1" source="distro" target="leg-truss">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>`,
      'Power & Rigging Plan'
    ),
  },
  {
    id: 'tpl-blank',
    name: 'Blank Draw.io Diagram',
    category: 'General Diagram',
    description: 'Clean blank Draw.io canvas with full shape libraries, connectors, layers, and export tools.',
    xml: wrapMxGraphCells('', 'Untitled AV Diagram'),
  },
];
