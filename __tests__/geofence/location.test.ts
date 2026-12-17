import { coordinateFields, currentCoordinates, locationService, setLocationService, unavailableLocation } from '../../src/geofence/location';
import { fakeLocation } from '../support/geofenceFakes';

describe('currentCoordinates', () => {
  test('returns the fix when location is allowed and on', async () => {
    const { service } = fakeLocation({ status: { access: 'whenInUse', canAskAgain: true } });
    await expect(currentCoordinates(service)).resolves.toEqual({ latitude: 41.6973, longitude: 44.8015, accuracy: 12 });
  });

  test('never asks for permission and takes no fix when it was refused or not yet asked', async () => {
    for (const access of ['denied', 'undetermined', 'unavailable'] as const) {
      const { service } = fakeLocation({ status: { access, canAskAgain: false } });
      await expect(currentCoordinates(service)).resolves.toBeNull();
      expect(service.currentPosition).not.toHaveBeenCalled();
      expect(service.requestWhenInUse).not.toHaveBeenCalled();
    }
  });

  test('is null with location services off or when the fix fails', async () => {
    const off = fakeLocation({ servicesEnabled: false });
    await expect(currentCoordinates(off.service)).resolves.toBeNull();
    const failing = fakeLocation();
    (failing.service.currentPosition as jest.Mock).mockRejectedValueOnce(new Error('timeout'));
    await expect(currentCoordinates(failing.service)).resolves.toBeNull();
  });

  test('uses the registered service, which is unavailable by default', async () => {
    expect(locationService()).toBe(unavailableLocation);
    await expect(currentCoordinates()).resolves.toBeNull();
    const { service } = fakeLocation();
    setLocationService(service);
    await expect(currentCoordinates()).resolves.toMatchObject({ latitude: 41.6973 });
    setLocationService(unavailableLocation);
  });
});

test('request fields carry latitude and longitude only (the API has no accuracy field)', () => {
  expect(coordinateFields({ latitude: 1.5, longitude: 2.5, accuracy: 30 })).toEqual({ latitude: 1.5, longitude: 2.5 });
  expect(coordinateFields(null)).toEqual({});
});
