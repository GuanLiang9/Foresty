// Dev-only sheet: every stage of the chosen plants. Open /tests/plant-sheet.html?p=peony,magnolia (vite dev server).
import { createRoot } from 'react-dom/client';
import Plant from '../src/components/Plant';
import { SP } from '../src/data';
import { STAGES } from '../src/lib/evolution';

const q = new URLSearchParams(location.search);
const ids = (q.get('p') || 'peony,dangle,magnolia,bonsai,hydrangea,wisteria').split(',').filter((x) => SP[x]);
const grow = q.has('grow');
const cols = grow ? [0.15, 0.35, 0.55, 0.75, 1] : STAGES.map((_, i) => i);

createRoot(document.getElementById('root')).render(
  <div style={{ padding: 16 }}>
    {ids.map((id) => (
      <div key={id} data-row={id} style={{ marginBottom: 10 }}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>{SP[id].name} <span style={{ opacity: 0.5 }}>· {SP[id].rarity} · {SP[id].min} min · {SP[id].price} coins</span></div>
        <div style={{ display: 'flex', gap: 8 }}>
          {cols.map((c) => (
            <div key={c} style={{ width: 170, textAlign: 'center', background: 'radial-gradient(circle at 50% 80%, #1f3d33, #10241e)', borderRadius: 16, padding: '8px 0' }}>
              <Plant species={id} g={grow ? c : 1} stage={grow ? 0 : c} sway={false} style={{ width: 150, height: 180 }} />
              <div style={{ opacity: 0.6 }}>{grow ? `growing ${Math.round(c * 100)}%` : STAGES[c].name}</div>
            </div>
          ))}
        </div>
      </div>
    ))}
  </div>,
);
