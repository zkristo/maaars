// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CARDS_BY_ID } from '@maaars/cards';
import { App } from '../App';
import { CardView, buildWsrvCardUrl } from '../components/CardView';

describe('@maaars/web tabletop UI', () => {
  it('renders CardView schematic frame with live discount, token, and action cube overlays', () => {
    const card = CARDS_BY_ID.physics_complex;
    render(
      <CardView
        card={card}
        preferSchematic
        effectiveCost={10}
        resourceCount={3}
        actionUsed
        playerColor="blue"
      />,
    );

    expect(screen.getByText('Physics Complex')).toBeTruthy();
    expect(screen.getByText('10')).toBeTruthy();
    expect(screen.getByText('×3')).toBeTruthy();
    expect(screen.getByText('Used')).toBeTruthy();
  });

  it('renders Prelude cards in landscape with WebP wsrv srcSet and falls back cleanly', () => {
    const prelude = CARDS_BY_ID.allied_bank;
    const { container } = render(<CardView card={prelude} size="sm" />);

    const cardWrapper = container.firstElementChild as HTMLElement;
    expect(cardWrapper.className).toContain('w-[182px]');
    expect(cardWrapper.className).toContain('h-[130px]');

    const img = screen.getByAltText('Allied Bank') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(buildWsrvCardUrl(prelude.image.fullUrl, 600));
    expect(img.getAttribute('srcset')).toContain(buildWsrvCardUrl(prelude.image.fullUrl, 380));
    expect(img.getAttribute('srcset')).toContain(buildWsrvCardUrl(prelude.image.fullUrl, 600));

    // Stage 1 failure -> Stage 2 direct Hadronikle fullUrl
    fireEvent.error(img);
    const directImg = screen.getByAltText('Allied Bank') as HTMLImageElement;
    expect(directImg.getAttribute('src')).toBe(prelude.image.fullUrl);
    expect(directImg.getAttribute('srcset')).toBeNull();

    // Stage 2 failure -> Stage 3 schematic fallback
    fireEvent.error(directImg);
    expect(screen.getByText('Allied Bank')).toBeTruthy();
  });

  it('launches local game from LauncherScreen, completes setup, and navigates mobile tabs', () => {
    localStorage.clear();
    render(<App />);

    expect(screen.getByText('MAAARS')).toBeTruthy();

    // Switch to Card & Trigger Explorer tab
    fireEvent.click(screen.getByText(/268-Card & Trigger Explorer/i));
    expect(screen.getByPlaceholderText(/Search 268 cards/i)).toBeTruthy();

    // Switch back to Local Tabletop and launch
    fireEvent.click(screen.getByText(/Local Tabletop/i));
    fireEvent.click(screen.getByText(/Launch Terraforming Mission/i));

    expect(screen.getByText(/Corporation & Initial Research/i)).toBeTruthy();

    // Keep at least one initial project card if not Beginner Corp, then confirm setup
    const setupImgs = screen.getAllByRole('img');
    if (setupImgs.length > 0) {
      fireEvent.click(setupImgs[setupImgs.length - 1]);
    }
    fireEvent.click(screen.getByRole('button', { name: /Confirm Setup & Launch/i }));

    // Mobile 4-tab bottom navigation bar is mounted
    const mapTab = screen.getByTestId('mobile-tab-board');
    const handTab = screen.getByTestId('mobile-tab-hand');
    const tableauTab = screen.getByTestId('mobile-tab-tableau');
    const actionsTab = screen.getByTestId('mobile-tab-actions');
    expect(mapTab).toBeTruthy();
    expect(handTab).toBeTruthy();
    expect(tableauTab).toBeTruthy();
    expect(actionsTab).toBeTruthy();

    // Switch to Hand tab and verify hand controls appear
    fireEvent.click(handTab);
    expect(screen.getByRole('button', { name: 'Playable' })).toBeTruthy();

    // Switch to Actions tab and verify global controls / standard projects render
    fireEvent.click(actionsTab);
    expect(screen.getAllByText(/Standard Projects/i).length).toBeGreaterThanOrEqual(1);
  });
});
