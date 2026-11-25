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
    let codeVerifier: string | undefined;
    let vehicles: PairVehicle[] = [];
    const app = this.homey.app as LynkCoApp;

    session.setHandler('get_auth_url', async () => {
      const authorization = app.client.createAuthorizationRequest();
      codeVerifier = authorization.codeVerifier;
      return authorization.url;
    });

    session.setHandler('connect_account', async ({ redirectUri }: ConnectAccountRequest) => {
      if (!codeVerifier) {
        throw new Error('Restart the login step to create a new authorization link.');
      }
      vehicles = await app.connectAccount(redirectUri, codeVerifier);
      return { count: vehicles.length };
    });

    session.setHandler('list_devices', async () =>
      vehicles.map(({ vin }) => ({
        name: `Lynk & Co (${vin.slice(-6)})`,
        data: { id: vin, vin },
      })),
    );
  }
};
