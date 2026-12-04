/**
 * cad2d-controls.js
 * Floating HUD overlay for 2D CAD drawings (.dxf / .dwg) in Prysmix.
 * Features:
 *  - Dark / Light sheet background toggle (shortcut: B)
 *  - AutoCAD Color 7 stroke & TEXT/MTEXT sprite contrast inversion
 *  - Collapsible per-layer visibility toggles (shortcut: L)
 */

import * as THREE from 'three';

const THEMES = {
  dark: {
    bg: 0x111318,
    neutralColor: 0xf4f6f9,
    neutralHex: '#f4f6f9',
    label: 'Light Sheet',
  },
  light: {
    bg: 0xf4f6f9,
    neutralColor: 0x111318,
    neutralHex: '#111318',
    label: 'Dark Sheet',
  },
};

function isNearBlackOrWhite(hex) {
  const c = new THREE.Color(hex);
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return lum < 0.12 || lum > 0.88;
}

export function attach2DCADControls({ scene, cadRoot, initialTheme = 'dark' }) {
  let theme = initialTheme;
  let layersOpen = false;

  // Snapshot original colors on meshes/lines and text sprites once
  cadRoot.traverse((node) => {
    if (node.userData?.isCadText) {
      if (node.userData.baseColorHex === undefined) {
        node.userData.baseColorHex = node.userData.colorHex || '#ffffff';
      }
      return;
    }

    if (node.material) {
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((mat) => {
        if (mat.color && mat.userData.baseColor === undefined) {
          mat.userData.baseColor = mat.color.getHex();
        }
      });
    }
  });

  // Group objects by layer name
  const layerMap = new Map();
  cadRoot.traverse((node) => {
    if (node === cadRoot) return;
    if (node.isMesh || node.isLine || node.isPoints || node.isSprite) {
      const layerName =
        node.userData?.layer ||
        (node.parent && node.parent !== cadRoot ? node.parent.name : '') ||
        '0';
      if (!layerMap.has(layerName)) {
        layerMap.set(layerName, []);
      }
      layerMap.get(layerName).push(node);
    }
  });

  const sortedLayers = Array.from(layerMap.keys()).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  );

  // Build floating HUD container
  const hud = document.createElement('div');
  hud.className = 'cad2d-hud';
  Object.assign(hud.style, {
    position: 'fixed',
    top: '14px',
    right: '14px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '8px',
    zIndex: '25',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontSize: '12px',
    color: '#e4e7ec',
  });

  const bar = document.createElement('div');
  Object.assign(bar.style, {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '5px 7px',
    background: 'rgba(18, 20, 26, 0.82)',
    backdropFilter: 'blur(12px)',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    borderRadius: '10px',
    boxShadow: '0 6px 20px rgba(0, 0, 0, 0.4)',
  });

  function makeButton(html) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = html;
    Object.assign(btn.style, {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      padding: '5px 9px',
      background: 'transparent',
      border: '1px solid transparent',
      borderRadius: '7px',
      color: '#e4e7ec',
      fontSize: '12px',
      fontWeight: '500',
      cursor: 'pointer',
    });
    btn.addEventListener('mouseenter', () => {
      btn.style.background = 'rgba(255, 255, 255, 0.09)';
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.background = 'transparent';
    });
    return btn;
  }

  const kbdStyle =
    'display:inline-block;padding:1px 5px;font-size:10px;border-radius:4px;' +
    'background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.18);color:#cbd2d9;';

  const themeBtn = makeButton(
    `<span>${THEMES[theme].label}</span><kbd style="${kbdStyle}">B</kbd>`
  );
  const layersBtn = makeButton(
    `<span>Layers (${sortedLayers.length})</span><kbd style="${kbdStyle}">L</kbd>`
  );

  bar.append(themeBtn, layersBtn);
  hud.appendChild(bar);

  // Collapsible Layers Drawer
  const drawer = document.createElement('div');
  Object.assign(drawer.style, {
    display: 'none',
    flexDirection: 'column',
    width: '230px',
    maxHeight: '320px',
    padding: '8px',
    background: 'rgba(18, 20, 26, 0.9)',
    backdropFilter: 'blur(12px)',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    borderRadius: '10px',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
  });

  const drawerHeader = document.createElement('div');
  Object.assign(drawerHeader.style, {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: '6px',
    marginBottom: '6px',
    borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
    fontWeight: '600',
  });

  const quickActions = document.createElement('div');
  Object.assign(quickActions.style, { display: 'flex', gap: '6px' });

  const allBtn = makeButton('All');
  const noneBtn = makeButton('None');
  allBtn.style.padding = '2px 6px';
  noneBtn.style.padding = '2px 6px';
  quickActions.append(allBtn, noneBtn);

  const titleSpan = document.createElement('span');
  titleSpan.textContent = 'CAD Layers';
  drawerHeader.append(titleSpan, quickActions);

  const list = document.createElement('div');
  Object.assign(list.style, {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    overflowY: 'auto',
    paddingRight: '2px',
  });

  const checkboxes = [];

  sortedLayers.forEach((layerName) => {
    const nodes = layerMap.get(layerName);
    const initiallyVisible = nodes.some((n) => n.visible !== false);

    const row = document.createElement('label');
    Object.assign(row.style, {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      padding: '4px 6px',
      borderRadius: '6px',
      cursor: 'pointer',
      userSelect: 'none',
    });
    row.addEventListener('mouseenter', () => {
      row.style.background = 'rgba(255, 255, 255, 0.06)';
    });
    row.addEventListener('mouseleave', () => {
      row.style.background = 'transparent';
    });

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = initiallyVisible;
    cb.style.accentColor = '#38bdf8';

    cb.addEventListener('change', () => {
      nodes.forEach((n) => {
        n.visible = cb.checked;
      });
    });

    const nameEl = document.createElement('span');
    nameEl.textContent = layerName;
    Object.assign(nameEl.style, {
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      flex: '1',
    });

    const countEl = document.createElement('span');
    countEl.textContent = String(nodes.length);
    countEl.style.color = '#8b949e';
    countEl.style.fontSize = '11px';

    row.append(cb, nameEl, countEl);
    list.appendChild(row);
    checkboxes.push({ cb, nodes });
  });

  allBtn.addEventListener('click', () => {
    checkboxes.forEach(({ cb, nodes }) => {
      cb.checked = true;
      nodes.forEach((n) => {
        n.visible = true;
      });
    });
  });

  noneBtn.addEventListener('click', () => {
    checkboxes.forEach(({ cb, nodes }) => {
      cb.checked = false;
      nodes.forEach((n) => {
        n.visible = false;
      });
    });
  });

  drawer.append(drawerHeader, list);
  hud.appendChild(drawer);
  document.body.appendChild(hud);

  function setTheme(nextTheme) {
    theme = nextTheme;
    const cfg = THEMES[theme];
    scene.background = new THREE.Color(cfg.bg);
    themeBtn.innerHTML = `<span>${cfg.label}</span><kbd style="${kbdStyle}">B</kbd>`;

    cadRoot.traverse((node) => {
      // Recolor TEXT / MTEXT canvas sprites when AutoCAD Color 7 (black/white) is used
      if (node.userData?.isCadText && typeof node.userData.recolorText === 'function') {
        const baseHex = node.userData.baseColorHex || '#ffffff';
        const baseInt = new THREE.Color(baseHex).getHex();
        if (isNearBlackOrWhite(baseInt)) {
          node.userData.recolorText(cfg.neutralHex);
        }
        return;
      }

      if (!node.material) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((mat) => {
        if (!mat.color || mat.userData.baseColor === undefined) return;
        const base = mat.userData.baseColor;
        if (isNearBlackOrWhite(base)) {
          mat.color.setHex(cfg.neutralColor);
        } else {
          mat.color.setHex(base);
        }
      });
    });
  }

  function toggleTheme() {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }

  function toggleLayers() {
    layersOpen = !layersOpen;
    drawer.style.display = layersOpen ? 'flex' : 'none';
  }

  themeBtn.addEventListener('click', toggleTheme);
  layersBtn.addEventListener('click', toggleLayers);

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;

    const key = e.key.toLowerCase();
    if (key === 'b') {
      e.preventDefault();
      toggleTheme();
    } else if (key === 'l') {
      e.preventDefault();
      toggleLayers();
    }
  }

  window.addEventListener('keydown', onKeyDown);

  // Apply initial theme immediately so dark/light lines and text sprites match the sheet
  setTheme(theme);

  return {
    setTheme,
    toggleTheme,
    toggleLayers,
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      hud.remove();
    },
  };
}
