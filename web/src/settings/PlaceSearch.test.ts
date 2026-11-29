import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { stubApi } from '../test-helpers';
import PlaceSearch from './PlaceSearch.svelte';

const PLACES = [
  { label: 'Springfield, Illinois, United States', latitude: 39.78, longitude: -89.65 },
  { label: 'Springfield, Missouri, United States', latitude: 37.21, longitude: -93.29 },
];

const FIRST = PLACES[0] as (typeof PLACES)[number];
const SECOND = PLACES[1] as (typeof PLACES)[number];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PlaceSearch', () => {
  it('searches on Enter and hands the chosen place over', async () => {
    const sent = stubApi({ 'POST homepage/weather/coordinates': { data: PLACES } });
    const onpick = vi.fn();
    render(PlaceSearch, { path: 'homepage/weather/coordinates', onpick });

    const box = screen.getByPlaceholderText('City or postcode');
    await fireEvent.input(box, { target: { value: 'Springfield' } });
    await fireEvent.keyDown(box, { key: 'Enter' });

    const first = await screen.findByRole('button', { name: FIRST.label });
    expect(screen.getByRole('button', { name: SECOND.label })).toBeInTheDocument();
    expect(sent.at(-1)).toMatchObject({
      method: 'POST',
      path: 'homepage/weather/coordinates',
      body: { query: 'Springfield' },
    });

    await fireEvent.click(first);

    expect(onpick).toHaveBeenCalledWith(FIRST);
    expect(screen.queryByRole('button', { name: SECOND.label })).toBeNull();
  });

  it('searches with the Search button', async () => {
    stubApi({ 'POST homepage/weather/coordinates': { data: PLACES } });
    render(PlaceSearch, { path: 'homepage/weather/coordinates', onpick: vi.fn() });

    await fireEvent.input(screen.getByPlaceholderText('City or postcode'), {
      target: { value: 'Spring' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(await screen.findByRole('button', { name: FIRST.label })).toBeInTheDocument();
  });

  it('says so when nothing is found', async () => {
    stubApi({ 'POST homepage/weather/coordinates': { data: [] } });
    render(PlaceSearch, { path: 'homepage/weather/coordinates', onpick: vi.fn() });

    await fireEvent.input(screen.getByPlaceholderText('City or postcode'), {
      target: { value: 'Nowhere' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(await screen.findByText('No places found')).toBeInTheDocument();
  });

  it('shows the error of a failed search', async () => {
    stubApi({
      'POST homepage/weather/coordinates': {
        status: 500,
        message: 'The place search cannot be reached',
      },
    });
    render(PlaceSearch, { path: 'homepage/weather/coordinates', onpick: vi.fn() });

    await fireEvent.input(screen.getByPlaceholderText('City or postcode'), {
      target: { value: 'Rome' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The place search cannot be reached',
    );
  });
});
