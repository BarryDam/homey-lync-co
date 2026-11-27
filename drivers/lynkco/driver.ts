import Homey from 'homey';
import PairSession from 'homey/lib/PairSession';
import LynkCoApp = require('../../app');

interface ConnectAccountRequest {
  redirectUri: string;
}

interface PairVehicle {
  vin: string;
}

module.exports = class LynkCoDriver extends Homey.Driver {
  async onPair(session: PairSession) {
    const getVehicles = this.registerLoginHandlers(session);

    session.setHandler('list_devices', async () =>
      getVehicles().map(({ vin }) => ({
        name: `Lynk & Co (${vin.slice(-6)})`,
        data: { id: vin, vin },
      })),
    );
  }

  async onRepair(session: PairSession, device: Homey.Device): Promise<void> {
    const deviceData = device.getData() as { vin?: unknown };
    const vin = deviceData.vin;
    if (typeof vin !== 'string' || vin.length === 0) {
      throw new Error('Could not find the vehicle identifier needed to repair this device.');
    }

    const app = this.homey.app as LynkCoApp;
    this.registerLoginHandlers(session, vin, async () => {
      await app.getVehicleData(vin);
      await device.setAvailable();
    });
  }

  private registerLoginHandlers(
    session: PairSession,
    expectedVin?: string,
    onConnected?: () => Promise<void>,
  ): () => PairVehicle[] {
    let codeVerifier: string | undefined;
    let vehicles: PairVehicle[] = [];
    const app = this.homey.app as LynkCoApp;

    session.setHandler('get_auth_url', async () => {
      const authorization = app.client.createAuthorizationRequest();
      codeVerifier = authorization.codeVerifier;
      return { url: authorization.url, isRepair: expectedVin !== undefined };
    });

    session.setHandler('connect_account', async ({ redirectUri }: ConnectAccountRequest) => {
      if (!codeVerifier) {
        throw new Error('Restart the login step to create a new authorization link.');
      }
      vehicles = await app.connectAccount(redirectUri, codeVerifier, expectedVin);
      codeVerifier = undefined;
      await onConnected?.();
      return { count: vehicles.length, isRepair: expectedVin !== undefined };
    });

    return () => vehicles;
  }
};
