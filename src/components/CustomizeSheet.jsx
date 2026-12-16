import { useEffect } from 'react';
import { saveSettings, useSettings } from '../store.js';
import { ACCENTS, BACKDROPS, CORNERS, FONTS, LOOKS, MODES, SPACINGS, fontById, loadAllFonts } from '../lib/theme.js';
import { DEFAULT_HEART, HEART_COLORS } from '../lib/logo.js';
import { DAY_CARDS } from '../lib/homeCards.js';
import { ArrangeList, Switch } from './CardStack.jsx';
import { HeartMark, Sheet } from './ui.jsx';

/** Everything about how the app looks, in one place. Changes show right away behind the sheet. */
export default function CustomizeSheet({ onClose }) {
  const s = useSettings();
  useEffect(loadAllFonts, []);
  const look = LOOKS.find((l) => l.id === s.look) || LOOKS[0];
  const classic = look.id === 'classic';
  const accent = (s.accent || '').toLowerCase();
  const isPreset = ACCENTS.some((a) => a.hex === accent);
  const matches = accent === look.accent && s.headingFont === look.font;
  const pick = (key, options, label) => (
    <div className="seg cus-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} aria-pressed={s[key] === o.id} onClick={() => saveSettings({ [key]: o.id })}>{o.name}</button>
      ))}
    </div>
  );

  return (
    <Sheet title="Customize" onClose={onClose}>
      <section className="set-sec">
        <h3>Look</h3>
        <div className="look-list" role="group" aria-label="Look">
          {LOOKS.map((l) => (
            <button key={l.id} className={`look-opt lo-${l.id}`} aria-pressed={look.id === l.id} onClick={() => saveSettings({ look: l.id })}>
              <span className="lo-art" aria-hidden="true"><i /><i /><i /></span>
              {l.name}
            </button>
          ))}
        </div>
        {classic ? <p className="muted small">Classic is the original dark look.</p> : pick('lookMode', MODES, 'Light or dark')}
        {!matches && (
          <button className="link-btn" onClick={() => saveSettings({ accent: look.accent, headingFont: look.font })}>
            Use {look.name}’s own color and font ({fontById(look.font).name})
          </button>
        )}
      </section>

      <section className="set-sec">
        <h3>Accent color</h3>
        <div className="swatches" role="group" aria-label="Accent color">
          {ACCENTS.map((a) => (
            <button key={a.id} className="swatch" style={{ '--c': a.hex }} aria-pressed={accent === a.hex} aria-label={a.name} title={a.name} onClick={() => saveSettings({ accent: a.hex })} />
          ))}
          <label className={`swatch swatch-custom${isPreset ? '' : ' on'}`} title="Pick any color">
            <input
              id="accent-custom"
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(accent) ? accent : ACCENTS[0].hex}
              onChange={(e) => saveSettings({ accent: e.target.value })}
              aria-label="Pick any accent color"
            />
          </label>
        </div>
      </section>

      <section className="set-sec">
        <h3>Heading font</h3>
        <div className="font-list" role="group" aria-label="Heading font">
          {FONTS.map((f) => (
            <button key={f.id} className="font-opt" aria-pressed={fontById(s.headingFont).id === f.id} onClick={() => saveSettings({ headingFont: f.id })}>
              <span className="sample" style={{ fontFamily: `${f.family}, system-ui, sans-serif`, fontWeight: f.weight, letterSpacing: f.tracking, fontSize: 26 * (f.scale || 1) ** 1.8 }}>Thursday</span>
              <span className="fname">{f.name}</span>
            </button>
          ))}
        </div>
      </section>

      {!classic && (
        <section className="set-sec">
          <h3>Spacing</h3>
          {pick('spacing', SPACINGS, 'Spacing')}
          <h3>Corners</h3>
          {pick('corners', CORNERS, 'Corners')}
          <h3>Background color</h3>
          {pick('backdrop', BACKDROPS, 'Background color')}
          <div className="cus-row">
            <span>Names under every tab</span>
            <Switch on={!!s.tabNames} label="Names under every tab" onChange={(v) => saveSettings({ tabNames: v })} />
          </div>
        </section>
      )}

      <section className="set-sec">
        <h3>Home cards</h3>
        <p className="muted small">Drag to reorder. Half cards sit side by side. A card stays hidden until it has something to show.</p>
        <ArrangeList page="day" cards={DAY_CARDS} />
      </section>

      <section className="set-sec">
        <h3>Logo and app icon heart</h3>
        <HeartColor />
      </section>
    </Sheet>
  );
}

function HeartColor() {
  const s = useSettings();
  const current = (s.heartColor || DEFAULT_HEART).toLowerCase();
  const isPreset = HEART_COLORS.some((h) => h.hex === current);
  return (
    <>
      <div className="swatches" role="group" aria-label="Heart color">
        {HEART_COLORS.map((h) => (
          <button key={h.id} className="heart-swatch" aria-pressed={current === h.hex} aria-label={h.name} title={h.name} onClick={() => saveSettings({ heartColor: h.hex })}>
            <HeartMark color={h.hex} size={30} className="" />
          </button>
        ))}
        <label className={`swatch swatch-custom${isPreset ? '' : ' on'}`} title="Pick any color">
          <input type="color" value={current} onChange={(e) => saveSettings({ heartColor: e.target.value })} aria-label="Pick any heart color" />
        </label>
      </div>
      <p className="muted small" style={{ marginTop: 8 }}>
        The logo changes right away. iPhone keeps the Home Screen icon it saved when you added the app, so to update that too, remove lifestyle+ from your Home Screen and add it again from Safari.
      </p>
    </>
  );
}
