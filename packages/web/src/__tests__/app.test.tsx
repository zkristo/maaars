// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CARDS_BY_ID } from '@maaars/cards';
import { App } from '../App';
import { CardView } from '../components/CardView';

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

  it('launches local game from LauncherScreen and shows SetupModal + Explorer', () => {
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
  });
});
