import { render } from '@testing-library/react';
import CoverCanvas from './CoverCanvas';
import { TEMPLATES, DEFAULT_CONFIG } from '../templates/coverTemplates';
import { computeCoverCrop } from '../utils/asciiArt';

describe('CoverCanvas deterministic renderer', () => {
  test.each(TEMPLATES.map((t) => [t.id, t.fullName]))(
    'renders template "%s" (%s) without crashing on dark and light surfaces',
    (templateId) => {
      const dark = render(
        <CoverCanvas config={{ ...DEFAULT_CONFIG, template: templateId }} />
      );
      expect(dark.container.querySelector('svg')).toBeInTheDocument();
      dark.unmount();

      const light = render(
        <CoverCanvas
          config={{
            ...DEFAULT_CONFIG,
            template: templateId,
            backgroundColor: '#FFFFFF',
            foregroundColor: '#000000',
            blobPalette: 'monochrome',
          }}
        />
      );
      expect(light.container.querySelector('svg')).toBeInTheDocument();
      light.unmount();
    }
  );

  test('produces byte-identical SVG output for the same config and seed', () => {
    const cfg = { ...DEFAULT_CONFIG, template: 'circuit-branches', seed: 625 };
    const first = render(<CoverCanvas config={cfg} />);
    const second = render(<CoverCanvas config={cfg} />);

    expect(first.container.innerHTML).toBe(second.container.innerHTML);
  });

  test('falls back to "Untitled Article" when title is empty and hides title when showTitle is false', () => {
    const empty = render(<CoverCanvas config={{ ...DEFAULT_CONFIG, title: '' }} />);
    expect(empty.container.textContent).toContain('Untitled Article');
    empty.unmount();

    const hidden = render(
      <CoverCanvas config={{ ...DEFAULT_CONFIG, title: 'Hidden Title', showTitle: false }} />
    );
    expect(hidden.container.textContent).not.toContain('Hidden Title');
  });

  test('auto-wraps long titles into multiple lines when autoFit is enabled', () => {
    const longTitle =
      'The comprehensive architectural guide to building deterministic editorial covers for creators on X';
    const { container } = render(
      <CoverCanvas
        config={{
          ...DEFAULT_CONFIG,
          template: 'live-studio',
          title: longTitle,
          autoFit: true,
        }}
      />
    );
    const titleLines = Array.from(container.querySelectorAll('text')).filter(
      (el) => el.getAttribute('text-anchor') === 'middle' && el.textContent !== 'Live'
    );
    expect(titleLines.length).toBeGreaterThan(1);
  });

  test('renders Painted ASCII deterministically with blurred underpainting and custom image support', () => {
    const cfg = {
      ...DEFAULT_CONFIG,
      template: 'ascii-art',
      seed: 2340,
      backgroundColor: '#FFFFFF',
      foregroundColor: '#111111',
    };
    const first = render(<CoverCanvas config={cfg} />);
    const second = render(<CoverCanvas config={cfg} />);
    expect(first.container.innerHTML).toBe(second.container.innerHTML);
    expect(first.container.querySelector('feGaussianBlur')).toBeInTheDocument();
    expect(first.container.querySelectorAll('tspan').length).toBeGreaterThan(50);
    first.unmount();
    second.unmount();

    const customImage = {
      name: 'monet.jpg',
      cols: 4,
      rows: 2,
      cells: [
        [240, 248, 255],
        [180, 210, 240],
        [40, 60, 30],
        [20, 30, 15],
        [140, 160, 80],
        [210, 70, 50],
        [90, 130, 80],
        [50, 90, 160],
      ],
      underpaintingUrl: 'data:image/png;base64,iVBORw0KGgo=',
    };
    const withCustom = render(<CoverCanvas config={cfg} customAsciiImage={customImage} />);
    expect(withCustom.container.querySelector('image')).toBeInTheDocument();
    withCustom.unmount();
  });

  test('computeCoverCrop enables vertical or horizontal panning when image overflows 5:2', () => {
    const tall = computeCoverCrop(1000, 1000, 0.5, 0);
    expect(tall.canPanY).toBe(true);
    expect(tall.canPanX).toBe(false);
    expect(tall.sy).toBe(0);

    const tallBottom = computeCoverCrop(1000, 1000, 0.5, 1);
    expect(tallBottom.sy).toBeCloseTo(600, 1);

    const wide = computeCoverCrop(4000, 1000, 1, 0.5);
    expect(wide.canPanX).toBe(true);
    expect(wide.canPanY).toBe(false);
    expect(wide.sx).toBeCloseTo(1500, 1);

    const exact = computeCoverCrop(1630, 652, 0.5, 0.5);
    expect(exact.canPanX).toBe(false);
    expect(exact.canPanY).toBe(false);
  });
});
