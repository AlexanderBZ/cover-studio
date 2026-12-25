import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';
import { TEMPLATES } from './templates/coverTemplates';

describe('X Article Cover Generator App', () => {
  test('renders Cover Studio with default canvas and Customize drawer closed', () => {
    render(<App />);
    expect(screen.getByText('Cover Studio')).toBeInTheDocument();
    expect(screen.getByLabelText('Article title')).toHaveValue(
      'The ultimate guide to clipping'
    );
    expect(screen.queryByLabelText('Customize cover')).not.toBeInTheDocument();
  });

  test('updates the live cover canvas when editing the inline title', () => {
    render(<App />);
    const input = screen.getByLabelText('Article title');
    fireEvent.change(input, { target: { value: 'Shipping Fast on X' } });
    expect(screen.getByLabelText('Generated cover: Shipping Fast on X')).toBeInTheDocument();
  });

  test('filters styles between All, Minimal, and Fun tabs', () => {
    render(<App />);
    const minimalCount = TEMPLATES.filter((t) => t.category === 'minimal').length;
    const funCount = TEMPLATES.filter((t) => t.category === 'fun').length;

    const funTab = screen.getByRole('tab', { name: `Fun (${funCount})` });
    fireEvent.click(funTab);
    expect(screen.getByText('Blobs')).toBeInTheDocument();
    expect(screen.queryByText('Timeline')).not.toBeInTheDocument();

    const minimalTab = screen.getByRole('tab', { name: `Minimal (${minimalCount})` });
    fireEvent.click(minimalTab);
    expect(screen.getByText('Timeline')).toBeInTheDocument();
    expect(screen.queryByText('Blobs')).not.toBeInTheDocument();
  });

  test('switches to 6-Up Variations mode and pins a variation to the tray', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Variations (6)' }));
    expect(screen.getByText(/6 Seed Variations/i)).toBeInTheDocument();

    const pinButtons = screen.getAllByRole('button', { name: 'Pin' });
    expect(pinButtons.length).toBe(6);
    fireEvent.click(pinButtons[1]);

    expect(screen.getByText('Pinned Covers (1)')).toBeInTheDocument();
  });

  test('shows an inline validation error when pasting invalid JSON recipe', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Export/i }));
    fireEvent.click(screen.getByRole('button', { name: /Paste JSON Recipe/i }));

    const textarea = screen.getByPlaceholderText(/timeline-clipping/i);
    fireEvent.change(textarea, { target: { value: '{invalid json!!!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply Recipe' }));

    expect(
      screen.getByText('Invalid JSON — check syntax and try again.')
    ).toBeInTheDocument();
  });

  test('allows entering custom hex codes in Customize -> Surface', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Customize' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Surface' }));

    const bgHex = screen.getByLabelText('Background hex code');
    fireEvent.change(bgHex, { target: { value: '#112233' } });

    const bgRect = container.querySelector('.canvas-frame svg rect');
    expect(bgRect).toHaveAttribute('fill', '#112233');
  });
});
